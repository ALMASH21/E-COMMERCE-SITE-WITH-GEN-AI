import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import { apiRequest } from "../api.js";
import "./AnalyticsPage.css";

const FALLBACK_SUGGESTIONS = [
  "How many orders were placed this month?",
  "What is the total revenue this month?",
  "Show monthly revenue for the last 6 months.",
  "Which categories generate the highest revenue?",
  "Which products are selling best?",
  "Who are the top 5 customers by spending?",
];

const STATE_COPY = {
  ready: "Model ready",
  warming_up: "Warming up the model",
  initializing: "Checking the model",
  unavailable: "Model unavailable",
  error: "Model error",
};

function formatCell(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") {
    return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function statusTone(state) {
  if (state === "ready") return "ready";
  if (state === "warming_up" || state === "initializing") return "warming";
  return "down";
}

function LoadingCard() {
  return (
    <article className="analytics-ai-answer analytics-ai-loading" aria-live="polite">
      <div className="analytics-ai-loading-head">
        <span className="analytics-ai-spinner" />
        <div>
          <strong>Reading your store data…</strong>
          <p>Selecting the right collections, generating a safe query and interpreting the real results.</p>
        </div>
      </div>
      <div className="analytics-ai-skeleton"><span /><span /><span /></div>
      <div className="analytics-ai-skeleton analytics-ai-skeleton--short"><span /><span /></div>
    </article>
  );
}

function AnswerCard({ response, showQuery, onToggleQuery }) {
  const table = response.table;
  const timings = response.meta?.timings || {};
  return (
    <article className="analytics-ai-answer">
      <div className="analytics-ai-answer-head">
        <span className="analytics-ai-answer-badge"><Icon name="sparkles" size={14} /> Insight</span>
        <span className="analytics-ai-answer-meta">
          {response.meta?.rowCount ?? 0} row(s)
          {timings.totalMs ? ` · ${Math.round(timings.totalMs)} ms` : ""}
        </span>
      </div>
      <p className="analytics-ai-answer-text">{response.answer}</p>

      {table?.columns?.length > 0 && table.rows?.length > 0 && (
        <div className="analytics-ai-table-wrap">
          <table className="analytics-ai-table">
            <thead>
              <tr>{table.columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((row, index) => (
                <tr key={`row-${index}`}>
                  {table.columns.map((column) => <td key={column.key}>{formatCell(row[column.key])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="analytics-ai-answer-actions">
        <button onClick={onToggleQuery} type="button">
          <Icon name="list" size={14} /> {showQuery ? "Hide" : "Show"} generated query
        </button>
        <span>
          {response.meta?.resultCached ? "Cached result" : "Fresh result"}
          {response.meta?.answerSource === "fallback" ? " · direct summary" : ""}
        </span>
      </div>
      {showQuery && (
        <pre className="analytics-ai-code">{JSON.stringify(response.query, null, 2)}</pre>
      )}
    </article>
  );
}

export function AnalyticsDenied({ navigate, user }) {
  return (
    <div className="analytics-ai-denied">
      <div className="analytics-ai-denied-card">
        <span className="analytics-ai-denied-icon"><Icon name="lock" size={24} /></span>
        <p className="eyebrow">OWNER ONLY</p>
        <h1>AI Analytics is restricted</h1>
        <p>
          You are signed in as <strong>{user?.role || "an unknown role"}</strong>.
          Only the store owner can open the AI Data Analyst.
        </p>
        <div className="analytics-ai-denied-actions">
          <button onClick={() => navigate("owner")} type="button">Back to dashboard</button>
          <button className="analytics-ai-denied-secondary" onClick={() => navigate("home")} type="button">View store</button>
        </div>
      </div>
    </div>
  );
}

export default function AnalyticsPage({ navigate, user }) {
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [response, setResponse] = useState(null);
  const [lastQuestion, setLastQuestion] = useState("");
  const [history, setHistory] = useState([]);
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [suggestions, setSuggestions] = useState(FALLBACK_SUGGESTIONS);
  const [showQuery, setShowQuery] = useState(false);
  const inputRef = useRef(null);

  const loadStatus = useCallback(async () => {
    try {
      const data = await apiRequest("/analytics/status");
      setStatus(data);
      setStatusError("");
    } catch (requestError) {
      setStatusError(requestError.message);
    }
  }, []);

  const loadSuggestions = useCallback(async () => {
    try {
      const data = await apiRequest("/analytics/suggestions");
      if (Array.isArray(data.suggestions) && data.suggestions.length) {
        setSuggestions(data.suggestions);
      }
    } catch {
      // Keep the local fallback suggestions.
    }
  }, []);

  useEffect(() => {
    (async () => {
      await Promise.all([loadStatus(), loadSuggestions()]);
    })();
  }, [loadStatus, loadSuggestions]);

  const modelState = status?.model?.state || "initializing";
  useEffect(() => {
    if (modelState === "ready" || modelState === "unavailable" || modelState === "error") return undefined;
    const timer = setInterval(loadStatus, 5000);
    return () => clearInterval(timer);
  }, [loadStatus, modelState]);

  async function runQuestion(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed || asking) return;
    const entryId = Date.now();
    setQuestion("");
    setAsking(true);
    setError("");
    setResponse(null);
    setShowQuery(false);
    setLastQuestion(trimmed);
    setHistory((previous) => [{ id: entryId, question: trimmed }, ...previous].slice(0, 6));

    try {
      const data = await apiRequest("/analytics/ask", {
        method: "POST",
        body: JSON.stringify({ question: trimmed }),
      });
      setResponse(data);
      setStatus({ ...(status || {}), model: data.modelStatus });
      setHistory((previous) => previous.map((item) => (
        item.id === entryId ? { ...item, ok: true } : item
      )));
    } catch (requestError) {
      setError(requestError.message);
      setStatusError(requestError.status === 403 ? requestError.message : statusError);
      setHistory((previous) => previous.map((item) => (
        item.id === entryId ? { ...item, ok: false } : item
      )));
      loadStatus();
    } finally {
      setAsking(false);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }

  function submitQuestion(event) {
    event.preventDefault();
    runQuestion(question);
  }

  function retryLastQuestion() {
    if (lastQuestion) runQuestion(lastQuestion);
  }

  function clearConversation() {
    setQuestion("");
    setError("");
    setResponse(null);
    setShowQuery(false);
    setLastQuestion("");
    setHistory([]);
    inputRef.current?.focus();
  }

  const tone = statusTone(modelState);
  const statusLabel = STATE_COPY[modelState] || "Checking the model";

  return (
    <div className="analytics-ai-page">
      <div className="analytics-ai-head">
        <div>
          <p className="eyebrow section-eyebrow">OWNER INTELLIGENCE</p>
          <h1>AI Data Analyst</h1>
          <p>Ask questions about real orders, products, customers and activity. Answers are built from live MongoDB results.</p>
        </div>
        <button
          className={`analytics-ai-status analytics-ai-status--${tone}`}
          onClick={loadStatus}
          title="Refresh model status"
          type="button"
        >
          <span className="analytics-ai-status-dot" />
          <span>{statusLabel}</span>
          {status?.model?.model && <small>{status.model.model}</small>}
        </button>
      </div>

      {statusError && (
        <div className="analytics-ai-error analytics-ai-error--status" role="alert">
          <Icon name="alert" size={16} />
          <span>{statusError}</span>
          <button onClick={loadStatus} type="button">Check again</button>
        </div>
      )}

      {tone !== "ready" && (
        <div className={`analytics-ai-banner analytics-ai-banner--${tone}`} role="status">
          <span className="analytics-ai-banner-icon">
            <Icon name={tone === "warming" ? "sparkles" : "alert"} size={18} />
          </span>
          <div>
            <strong>
              {tone === "warming"
                ? "The local model is warming up."
                : "Ollama is not reachable right now."}
            </strong>
            <p>
              {tone === "warming"
                ? "The first answer may take a little longer while Qwen loads into memory."
                : "Start Ollama, make sure the configured model is pulled, then check again. You can still try a question."}
            </p>
          </div>
          <button onClick={loadStatus} type="button">Check again</button>
        </div>
      )}

      <div className="analytics-ai-layout">
        <section className="analytics-ai-main">
          <form className="analytics-ai-ask" onSubmit={submitQuestion}>
            <label htmlFor="analytics-question">Ask about your store</label>
            <div className="analytics-ai-input-row">
              <textarea
                id="analytics-question"
                maxLength={500}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    runQuestion(question);
                  }
                }}
                placeholder="e.g. What is the total revenue this month?"
                ref={inputRef}
                rows={2}
                value={question}
              />
              <button className="analytics-ai-submit" disabled={asking || !question.trim()} type="submit">
                {asking ? <span className="analytics-ai-spinner" /> : <Icon name="sparkles" size={16} />}
                {asking ? "Analyzing…" : "Ask"}
              </button>
            </div>
            <div className="analytics-ai-ask-foot">
              <span>{question.length}/500</span>
              <span>Read-only · real database results</span>
            </div>
          </form>

          {error && (
            <div className="analytics-ai-error" role="alert">
              <Icon name="alert" size={16} />
              <span>{error}</span>
              <button disabled={asking || !lastQuestion} onClick={retryLastQuestion} type="button">Retry</button>
            </div>
          )}

          {asking && <LoadingCard />}

          {!asking && response && (
            <AnswerCard
              onToggleQuery={() => setShowQuery((value) => !value)}
              response={response}
              showQuery={showQuery}
            />
          )}

          {!asking && !response && !error && (
            <section className="analytics-ai-empty">
              <span className="analytics-ai-empty-icon"><Icon name="trend" size={22} /></span>
              <h2>Turn store data into answers</h2>
              <p>Try one of these questions, or write your own.</p>
              <div className="analytics-ai-empty-chips">
                {suggestions.slice(0, 4).map((item) => (
                  <button key={item} onClick={() => runQuestion(item)} type="button">{item}</button>
                ))}
              </div>
            </section>
          )}

          {(response || history.length > 0) && (
            <button className="analytics-ai-clear" onClick={clearConversation} type="button">
              <Icon name="rotateCcw" size={14} /> Clear conversation
            </button>
          )}
        </section>

        <aside className="analytics-ai-side">
          <section className="analytics-ai-card">
            <div className="analytics-ai-card-head">
              <h2>Suggested questions</h2>
              <span>{suggestions.length}</span>
            </div>
            <div className="analytics-ai-suggestions">
              {suggestions.map((item) => (
                <button disabled={asking} key={item} onClick={() => runQuestion(item)} type="button">
                  {item}
                  <Icon name="arrow" size={13} />
                </button>
              ))}
            </div>
          </section>

          <section className="analytics-ai-card">
            <h2>How it works</h2>
            <ol className="analytics-ai-steps">
              <li><b>1</b><span>Your question is converted into a read-only MongoDB query.</span></li>
              <li><b>2</b><span>The query is validated against a strict allowlist.</span></li>
              <li><b>3</b><span>Only real database rows are sent back for interpretation.</span></li>
              <li><b>4</b><span>You see the answer, table and the generated query.</span></li>
            </ol>
          </section>

          {history.length > 0 && (
            <section className="analytics-ai-card">
              <h2>Recent questions</h2>
              <div className="analytics-ai-history">
                {history.map((item) => (
                  <button
                    className={item.ok === false ? "is-error" : ""}
                    disabled={asking}
                    key={item.id}
                    onClick={() => runQuestion(item.question)}
                    type="button"
                  >
                    <span>{item.question}</span>
                    <Icon name={item.ok === false ? "alert" : "rotateCcw"} size={13} />
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="analytics-ai-card analytics-ai-limits">
            <h2>Guardrails</h2>
            <dl>
              <div><dt>Access</dt><dd>Owner only</dd></div>
              <div><dt>Max rows</dt><dd>{status?.limits?.maxRows ?? 100}</dd></div>
              <div><dt>Query timeout</dt><dd>{status?.limits?.queryTimeoutMs ? `${status.limits.queryTimeoutMs} ms` : "8 s"}</dd></div>
              <div><dt>Collections</dt><dd>Orders, products, customers, activity</dd></div>
              <div><dt>Writes</dt><dd>Blocked</dd></div>
            </dl>
            <p className="analytics-ai-limits-note">
              Signed in as <strong>{user?.fullname || "Owner"}</strong> · role <strong>{user?.role}</strong>
            </p>
          </section>
        </aside>
      </div>

      <button className="analytics-ai-store-link" onClick={() => navigate("owner")} type="button">
        <Icon name="chevronLeft" size={14} /> Back to owner dashboard
      </button>
    </div>
  );
}
