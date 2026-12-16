const modelWarmup = require("../services/analytics/modelWarmup.service");
const schemaService = require("../services/analytics/schema.service");
const queryGeneration = require("../services/analytics/queryGeneration.service");
const queryValidation = require("../services/analytics/queryValidation.service");
const queryExecution = require("../services/analytics/queryExecution.service");
const insightService = require("../services/analytics/insight.service");
const { schemaCache, pipelineCache, resultCache } = require("../services/analytics/cache.service");

const SUGGESTIONS = [
    "How many orders were placed this month?",
    "What is the total revenue this month?",
    "Show monthly revenue for the last 6 months.",
    "Which categories generate the highest revenue?",
    "Which products are selling best?",
    "Which products are low in stock?",
    "Who are the top 5 customers by spending?",
    "What is the average order value this month?",
    "How many customers registered this week?",
    "Show me the latest business performance insights.",
];

let hasAnsweredQuestion = false;

function pickQueryForResponse(query) {
    const output = { operation: query.operation, collection: query.collection };
    if (query.pipeline) output.pipeline = query.pipeline;
    if (query.filter && Object.keys(query.filter).length) output.filter = query.filter;
    if (query.projection) output.projection = query.projection;
    if (query.sort) output.sort = query.sort;
    if (query.limit) output.limit = query.limit;
    return output;
}

async function ask(req, res, next) {
    const unsupportedFields = Object.keys(req.body || {}).filter((field) => field !== "question");
    if (unsupportedFields.length) {
        return res.status(400).json({ message: "Request contains unsupported fields." });
    }

    const question = String(req.body.question || "").trim();
    const timings = {};
    const startedAt = Date.now();

    try {
        if (!modelWarmup.isReady()) {
            const warmupStartedAt = Date.now();
            await modelWarmup.ensureReady();
            timings.warmupWaitMs = Date.now() - warmupStartedAt;
        }

        const schemaStartedAt = Date.now();
        const schemaContext = schemaService.getSchemaContext(question);
        timings.schemaMs = Date.now() - schemaStartedAt;

        const generationStartedAt = Date.now();
        const generated = await queryGeneration.generateQuery({ question, schemaContext });
        timings.queryGenerationMs = Date.now() - generationStartedAt;

        const validationStartedAt = Date.now();
        const validated = queryValidation.validateQuery(generated.query);
        timings.validationMs = Date.now() - validationStartedAt;

        const executionStartedAt = Date.now();
        const result = await queryExecution.executeQuery(validated.query);
        timings.executionMs = Date.now() - executionStartedAt;

        const insightStartedAt = Date.now();
        const insight = await insightService.generateInsight({
            question,
            query: validated.query,
            result,
        });
        timings.insightMs = Date.now() - insightStartedAt;
        timings.totalMs = Date.now() - startedAt;

        if (insight.source === "model") modelWarmup.markReady();

        const firstQuery = !hasAnsweredQuestion;
        hasAnsweredQuestion = true;

        console.log(
            `[analytics] ${firstQuery ? "First" : "Subsequent"} query completed in ${timings.totalMs} ms `
            + `(generation ${timings.queryGenerationMs} ms, execution ${timings.executionMs} ms, `
            + `insight ${timings.insightMs} ms, cached pipeline: ${generated.cached}, cached result: ${result.cached}).`,
        );

        return res.status(200).json({
            answer: insight.answer,
            table: insight.table,
            query: {
                ...pickQueryForResponse(validated.query),
                ...(typeof generated.query.title === "string" ? { title: generated.query.title.slice(0, 200) } : {}),
            },
            meta: {
                rowCount: result.rowCount,
                firstQuery,
                pipelineCached: generated.cached === true,
                resultCached: result.cached === true,
                answerSource: insight.source,
                model: modelWarmup.getStatus().model,
                timings,
            },
            modelStatus: modelWarmup.getStatus(),
        });
    } catch (error) {
        if (error.reason) console.warn(`[analytics] Query rejected: ${error.reason}`);
        return next(error);
    }
}

function getStatus(req, res) {
    return res.status(200).json({
        model: modelWarmup.getStatus(),
        limits: {
            maxRows: queryValidation.MAX_RESULT_ROWS,
            queryTimeoutMs: queryValidation.getQueryTimeoutMs(),
            maxPipelineStages: queryValidation.MAX_PIPELINE_STAGES,
            maxLookups: queryValidation.MAX_LOOKUPS,
        },
        cache: [schemaCache.stats(), pipelineCache.stats(), resultCache.stats()],
        checkedAt: new Date().toISOString(),
    });
}

function getSuggestions(req, res) {
    return res.status(200).json({ suggestions: SUGGESTIONS });
}

module.exports = { ask, getStatus, getSuggestions, SUGGESTIONS };
