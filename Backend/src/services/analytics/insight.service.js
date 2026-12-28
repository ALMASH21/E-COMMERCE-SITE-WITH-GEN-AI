const ollama = require("./ollama.service");
const { serializeValue } = require("./utils");

function humanizeLabel(key) {
    return String(key)
        .replace(/[_.]+/g, " ")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/\b\w/g, (character) => character.toUpperCase())
        .trim();
}

function stripThinking(text) {
    return String(text || "")
        .replace(/<(?:think|redacted_reasoning)>[\s\S]*?<\/(?:think|redacted_reasoning)>/gi, "")
        .replace(/^[\s\S]*?<\/(?:think|redacted_reasoning)>/i, "")
        .replace(/<\/?(?:think|redacted_reasoning)>/gi, "")
        .trim();
}

function buildTable(rows) {
    const columns = [];
    for (const row of rows.slice(0, 25)) {
        for (const key of Object.keys(row)) {
            if (!columns.includes(key) && columns.length < 8) columns.push(key);
        }
    }
    const tableRows = rows.slice(0, 100).map((row) => {
        const output = {};
        for (const key of columns) {
            output[key] = serializeValue(row[key]);
        }
        return output;
    });
    return {
        columns: columns.map((key) => ({ key, label: humanizeLabel(key) })),
        rows: tableRows,
    };
}

function normalizeCurrency(text) {
    return text.replace(/\$/g, "₹").replace(/\bUSD\b|\bUS dollars?\b/gi, "INR");
}

function fallbackAnswer(rows, table) {
    if (!rows.length) {
        return "No matching records were found for this question. Try widening the date range or rephrasing it.";
    }
    const preview = table.rows.slice(0, 3).map((row) => (
        Object.entries(row)
            .slice(0, 3)
            .map(([key, value]) => `${humanizeLabel(key)}: ${value}`)
            .join(", ")
    )).filter(Boolean).join(" | ");

    return [
        `The database returned ${rows.length} row(s) for this question.`,
        preview ? `First results — ${preview}.` : "",
        "The local model was unavailable, so this is a direct summary of the query results.",
    ].filter(Boolean).join(" ");
}

function buildSystemPrompt() {
    return [
        "You are the analytics assistant for the FasGifts store owner.",
        "You receive the exact rows returned by a read-only MongoDB query.",
        "Answer using ONLY those rows. Never invent numbers, products, customers, dates or trends.",
        "All money values are Indian rupees (INR). Use the ₹ symbol.",
        "If the rows are empty, clearly say that no matching records were found.",
        "If the rows do not answer the question, say what is missing instead of guessing.",
        "Write 2 to 5 concise sentences or short bullet points.",
        "Highlight the most important numerical insight first.",
        "Do not mention MongoDB, pipelines, collections or internal implementation unless the owner asks.",
    ].join("\n");
}

async function generateInsight({ question, query, result }) {
    const table = buildTable(result.rows);
    if (!result.rows.length) {
        return {
            answer: "No matching records were found for this question. Try widening the date range or rephrasing it.",
            table,
            source: "empty",
            metrics: null,
        };
    }

    const promptRows = table.rows.slice(0, 30);
    const prompt = [
        `Owner question: ${question}`,
        `Query result: ${query.operation} on ${query.collection}`,
        `Row count: ${result.rowCount}`,
        `Rows (JSON): ${JSON.stringify(promptRows)}`,
        "Write the insight now.",
    ].join("\n");

    try {
        const resultFromModel = await ollama.chat({
            messages: [
                { role: "system", content: buildSystemPrompt() },
                { role: "user", content: prompt },
            ],
            temperature: 0.2,
            numPredict: 450,
            numCtx: 8192,
        });
        return {
            answer: normalizeCurrency(stripThinking(resultFromModel.content)),
            table,
            source: "model",
            metrics: resultFromModel.metrics,
            modelElapsedMs: resultFromModel.elapsedMs,
        };
    } catch (error) {
        console.warn(`[analytics] Insight generation unavailable: ${error.message}`);
        return {
            answer: fallbackAnswer(result.rows, table),
            table,
            source: "fallback",
            metrics: null,
            errorMessage: error.message,
        };
    }
}

module.exports = { generateInsight, buildTable, fallbackAnswer, humanizeLabel, normalizeCurrency };
