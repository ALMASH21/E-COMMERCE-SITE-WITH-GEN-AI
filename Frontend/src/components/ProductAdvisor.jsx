import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { apiRequest } from "../api.js";
import { updateAuthenticatedUser } from "../store/authSlice.js";
import Icon from "./Icon.jsx";
import formatCurrency from "../currency.js";
import "./ProductAdvisor.css";

function productId(product) {
  return String(product?._id || product?.id || "");
}

function ProductCards({ products, navigate }) {
  if (!products?.length) return <p className="advisor-tool-empty">No available products matched that request.</p>;
  return (
    <div className="advisor-product-cards">
      {products.map((product) => (
        <article className="advisor-product-card" key={product.id}>
          <div>
            <h4>{product.name}</h4>
            <p>{product.category} · {formatCurrency(product.price)}{product.discountPercent ? ` (${product.discountPercent}% off; ${formatCurrency(product.discountedPrice)})` : ""}</p>
            {product.description && <p>{product.description}</p>}
            {!!product.features?.length && <p>{product.features.join(" · ")}</p>}
          </div>
          <button onClick={() => navigate("product", product.id)} type="button">View product</button>
        </article>
      ))}
    </div>
  );
}

function ToolResults({ results, navigate }) {
  return results?.map((result, index) => {
    if (result.name === "search_products") {
      return <ProductCards key={`${result.name}-${index}`} navigate={navigate} products={result.data.products} />;
    }
    if (result.name === "compare_products") {
      const products = result.data.products || [];
      return (
        <div className="advisor-comparison-scroll" key={`${result.name}-${index}`}>
          <table className="advisor-comparison">
            <thead>
              <tr><th>Attribute</th>{products.map((product) => <th key={product.id}>{product.name}</th>)}</tr>
            </thead>
            <tbody>
              {[
                ["Listed price", (product) => formatCurrency(product.price)],
                ["Discounted price", (product) => formatCurrency(product.discountedPrice)],
                ["Color", (product) => product.color || "Not provided"],
                ["Availability", (product) => product.available ? "In stock" : "Out of stock"],
                ["Description", (product) => product.description || "Not provided"],
                ["Features", (product) => product.features?.join(", ") || "Not provided"],
                ["Specifications", (product) => product.specifications?.join(", ") || "Not provided"],
              ].map(([label, value]) => (
                <tr key={label}><th>{label}</th>{products.map((product) => <td key={product.id}>{value(product)}</td>)}</tr>
              ))}
              <tr><th>Product page</th>{products.map((product) => <td key={product.id}><button onClick={() => navigate("product", product.id)} type="button">View</button></td>)}</tr>
            </tbody>
          </table>
        </div>
      );
    }
    if (result.name === "get_my_order_status") {
      const order = result.data;
      if (order.error) return <p className="advisor-tool-empty" key={`${result.name}-${index}`}>{order.error}</p>;
      return (
        <article className="advisor-order-card" key={`${result.name}-${index}`}>
          <strong>{order.orderNumber} · {order.status}</strong>
          <small>Placed {new Date(order.placedAt).toLocaleDateString()}</small>
          <ul>{order.items.map((item, itemIndex) => <li key={`${item.name}-${itemIndex}`}>{item.name} × {item.quantity}</li>)}</ul>
          {order.tracking ? (
            <div>
              <p>{order.tracking.carrier || "Shipment"} · {order.tracking.trackingNumber}</p>
              {order.tracking.trackingUrl && <a href={order.tracking.trackingUrl} rel="noreferrer" target="_blank">Track shipment</a>}
            </div>
          ) : <small>No tracking number is available yet.</small>}
        </article>
      );
    }
    return null;
  });
}

export default function ProductAdvisor({ product = null, products = [], navigate, onClose }) {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [comparisonProductId, setComparisonProductId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [consentSaving, setConsentSaving] = useState(false);
  const [rememberPreferences, setRememberPreferences] = useState(Boolean(user?.preferences?.aiPersonalization));
  const id = product ? productId(product) : "";
  const isAvailable = product ? product.stock > 0 || product.inStock === true : true;
  const selectableProducts = product
    ? products.filter((item) => /^[a-f\d]{24}$/i.test(productId(item)) && productId(item) !== id && item.stock > 0)
    : [];

  async function changeMemoryConsent(enabled) {
    if (!user || user.role !== "customer") return;
    setConsentSaving(true);
    setError("");
    try {
      const preferences = {
        earlyAccess: user.preferences?.earlyAccess ?? true,
        journalNotes: user.preferences?.journalNotes ?? false,
        ...user.preferences,
        aiPersonalization: enabled,
      };
      const { user: savedUser } = await apiRequest("/users/profile", {
        method: "PATCH",
        body: JSON.stringify({ preferences }),
      });
      dispatch(updateAuthenticatedUser(savedUser));
      setRememberPreferences(enabled);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setConsentSaving(false);
    }
  }

  async function sendQuestion(text = question, compareSelected = false) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    if (product && !/^[a-f\d]{24}$/i.test(id)) {
      setError("This preview product is not in the live catalog. Start MongoDB and the backend, then run npm run seed from Backend to enable the advisor.");
      return;
    }
    const history = messages.slice(-10).map(({ role, text: messageText }) => ({ role, text: messageText }));
    setMessages((current) => [...current, { role: "user", text: trimmed }]);
    setQuestion("");
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest("/assistant/chat", {
        method: "POST",
        body: JSON.stringify({
          productId: id || undefined,
          comparisonProductId: comparisonProductId || undefined,
          compareSelected,
          message: trimmed,
          history,
        }),
      });
      setMessages((current) => [...current, { role: "assistant", text: result.reply, toolResults: result.toolResults || [] }]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <aside aria-label={product ? `Ask AI about ${product.name}` : "FasGifts shopping assistant"} className="product-advisor">
      <header className="product-advisor-header">
        <div className="product-advisor-title">
          <span aria-hidden="true"><Icon name="sparkles" size={16} /></span>
          <div><strong>FasGifts Gift Finder</strong><small>{product ? "Product advisor" : "Shopping assistant"}</small></div>
        </div>
        <button aria-label="Close AI advisor" className="product-advisor-close" onClick={onClose} type="button"><Icon name="close" size={17} /></button>
      </header>
      <div className="product-advisor-context">
        {product ? (
          <>
            <span>Current product</span>
            <strong>{product.name}</strong>
            <small>{formatCurrency(product.price)} · {isAvailable ? "In stock" : "Out of stock"}</small>
          </>
        ) : (
          <>
            <span>Catalog-wide help</span>
            <strong>Find the right gift or product</strong>
            <small>Answers use live in-stock catalog items</small>
          </>
        )}
      </div>
      <div className="product-advisor-thread" aria-live="polite" aria-label="Conversation">
        {!messages.length && (
          <div className="product-advisor-welcome">
            <p>{product ? "Ask about this product, compare it with another item, or find an in-stock alternative." : "Tell me who you’re shopping for, a budget, or the occasion. I’ll find relevant in-stock options."} I’ll use only facts in the store catalog.</p>
            <div className="product-advisor-suggestions">
              {(product
                ? ["What are its listed specifications?", "Find an in-stock alternative", "What should I know before buying?"]
                : user?.role === "customer"
                  ? ["Where is my latest order?", "How do I update my account details?", "How can I reset my password?"]
                  : ["Find a gift under ₹2,000", "What products are good for a new home?", "Show me popular accessories"]
              ).map((suggestion) => (
                <button key={suggestion} onClick={() => sendQuestion(suggestion)} type="button">{suggestion}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((message, index) => (
          <div className={`product-advisor-message is-${message.role}`} key={`${index}-${message.role}`}>
            <p>{message.role === "assistant" ? message.text.replace(/\$/g, "₹").replace(/\bUSD\b|\bUS dollars?\b/gi, "INR") : message.text}</p>
            <ToolResults navigate={navigate} results={message.toolResults} />
          </div>
        ))}
        {loading && <p className="product-advisor-loading" role="status">Checking the catalog and store information…</p>}
        {error && <p className="product-advisor-error" role="alert">{error}</p>}
      </div>
      {selectableProducts.length > 0 && (
        <>
          <label className="product-advisor-compare">
            Compare with
            <select onChange={(event) => setComparisonProductId(event.target.value)} value={comparisonProductId}>
              <option value="">Choose a product (optional)</option>
              {selectableProducts.map((item) => <option key={productId(item)} value={productId(item)}>{item.name}</option>)}
            </select>
          </label>
          <button
            className="product-advisor-compare-action"
            disabled={!comparisonProductId || loading}
            onClick={() => {
              const selectedProduct = selectableProducts.find((item) => productId(item) === comparisonProductId);
              if (selectedProduct) sendQuestion(`Compare ${product.name} with ${selectedProduct.name}.`, true);
            }}
            type="button"
          >
            Compare products
          </button>
        </>
      )}
      <form className="product-advisor-form" onSubmit={(event) => { event.preventDefault(); sendQuestion(); }}>
        <input aria-label="Ask the product advisor" maxLength={2000} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about this product…" value={question} />
        <button aria-label="Send message" disabled={loading || !question.trim()} type="submit"><Icon name="arrowUp" size={16} /></button>
      </form>
      {user?.role === "customer" ? (
        <>
          <label className="product-advisor-consent">
            <input checked={rememberPreferences} disabled={consentSaving} onChange={(event) => changeMemoryConsent(event.target.checked)} type="checkbox" />
            <span>Remember my shopping preferences for future recommendations</span>
          </label>
          <p className="product-advisor-footnote">Messages are sent to Google&apos;s Gemini API. FasGifts does not persist chat transcripts; a preference summary is stored only when you opt in.</p>
        </>
      ) : (
        <p className="product-advisor-footnote">Messages are sent to Google&apos;s Gemini API. FasGifts does not persist this conversation. Sign in to opt in to saved preferences.</p>
      )}
    </aside>
  );
}
