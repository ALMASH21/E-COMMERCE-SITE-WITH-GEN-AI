import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import "./App.css";
import Icon from "./components/Icon.jsx";
import ProductListing from "./ProductListing.jsx";
import ScreenPages from "./ScreenPages.jsx";
import listingProducts from "./data/listingProducts.js";
import { fetchCurrentUser, logoutAccount, setAuthError } from "./store/authSlice.js";
import { addToCart, changeCartQuantity, clearCart, getCartQuantityLimit, removeFromCart, syncCartProducts } from "./store/cartSlice.js";
import { setFavorites, toggleFavorite as toggleFavoriteAction } from "./store/favoritesSlice.js";
import { clearPromotion } from "./store/promotionSlice.js";
import { apiRequest, toCatalogProduct } from "./api.js";
import formatCurrency from "./currency.js";
import ProductAdvisor from "./components/ProductAdvisor.jsx";
import { getDiscountPercent, getEffectivePrice } from "./pricing.js";
import "./FasGiftsRefresh.css";

const editorialImage =
  "https://images.unsplash.com/photo-1512909006721-3d6018887383?auto=format&fit=crop&w=1400&q=80";
const corporateImage =
  "https://images.unsplash.com/photo-1607344645866-009c320b63e0?auto=format&fit=crop&w=1400&q=80";

function resolvePage(pathname) {
  if (pathname.startsWith("/accessories")) return "accessories";
  if (pathname.startsWith("/product")) return "product";
  if (pathname.startsWith("/cart")) return "cart";
  if (pathname.startsWith("/checkout")) return "checkout";
  if (pathname.startsWith("/reset-password")) return "resetPassword";
  if (pathname.startsWith("/policies")) return "policies";
  if (pathname.startsWith("/account")) return "account";
  if (pathname.startsWith("/profile")) return "profile";
  if (pathname.startsWith("/owner/analytics")) return "ownerAnalytics";
  if (pathname.startsWith("/owner/products")) return "ownerProducts";
  if (pathname.startsWith("/owner/inventory")) return "ownerInventory";
  if (pathname.startsWith("/owner/orders")) return "ownerOrders";
  if (pathname.startsWith("/owner/customers")) return "ownerCustomers";
  if (pathname.startsWith("/owner")) return "owner";
  return "home";
}

function productSlug(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/^(the|a|an)\s+/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function ProductCard({ product, isFavorite, onToggleFavorite, onAddToBag, onOpenProduct }) {
  const discount = getDiscountPercent(product);
  return (
    <article className="product-card">
      <div className={`product-image ${product.image ? "" : "product-image--watch"}`}>
        <button
          aria-label={`View ${product.name}`}
          className="product-image-open"
          onClick={onOpenProduct}
          type="button"
        >
          {product.image ? (
            <img src={product.image} alt="" loading="lazy" />
          ) : (
            <span className="product-fallback" aria-hidden="true">
              <span className="product-fallback-cat">{product.category}</span>
              <span className="product-fallback-name">{product.name}</span>
              <span className="product-fallback-mark">{product.name?.trim().charAt(0)}</span>
            </span>
          )}
        </button>
        {product.badge && <span className="product-card-badge">{product.badge}</span>}
        <button
          aria-label={`${isFavorite ? "Remove" : "Add"} ${product.name} ${isFavorite ? "from" : "to"} wishlist`}
          aria-pressed={isFavorite}
          className={`favorite-button ${isFavorite ? "is-favorite" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(product.id);
          }}
          type="button"
        >
          <Icon name="heart" size={16} />
        </button>
        <button
          disabled={product.stock <= 0}
          className="quick-add"
          onClick={(e) => {
            e.stopPropagation();
            onAddToBag(product);
          }}
          type="button"
        >
          {product.stock <= 0 ? "Sold out" : <>Add to bag <Icon name="plus" size={14} /></>}
        </button>
      </div>
      <p className="product-category">{product.category}</p>
      <h3 className="product-title">
        <button
          className="home-product-name"
          onClick={(e) => {
            e.stopPropagation();
            onOpenProduct();
          }}
          type="button"
        >
          {product.name}
        </button>
      </h3>
      <div className="product-meta">
        <span className="product-price">
          {discount > 0 && <del>{formatCurrency(product.price)}</del>}
          {formatCurrency(getEffectivePrice(product))}
        </span>
        {discount > 0 && <span className="product-discount">{discount}% off</span>}
      </div>
    </article>
  );
}

function App() {
  const dispatch = useDispatch();
  const auth = useSelector((state) => state.auth);
  const [category, setCategory] = useState("All gifts");
  const [page, setPage] = useState(() => resolvePage(window.location.pathname));
  const [products, setProducts] = useState([]);
  const [catalogStatus, setCatalogStatus] = useState("loading");
  const [selectedProductId, setSelectedProductId] = useState(() => {
    const parts = window.location.pathname.split("/product/");
    return parts[1] ? parts[1].replace(/\/$/, "") : "";
  });
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const favorites = useSelector((state) => state.favorites);
  const bag = useSelector((state) => state.cart);
  const promotion = useSelector((state) => state.promotion);
  const [checkoutIntent, setCheckoutIntent] = useState(null);
  const [panel, setPanel] = useState("");
  const panelRef = useRef(null);
  const panelTriggerRef = useRef(null);
  const [shoppingAssistantOpen, setShoppingAssistantOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const categories = useMemo(() => {
    const byName = new Map();
    products.forEach((product) => {
      const name = product.category?.trim();
      if (!name) return;
      const current = byName.get(name);
      if (!current || (!current.image && product.image)) byName.set(name, product);
    });
    return [...byName.entries()]
      .map(([name, product]) => ({ name, image: product.image || "", productId: product.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products]);

  const shownProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = category === "All gifts" || product.category === category;
      const matchesSearch =
        !query ||
        `${product.name} ${product.category}`.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [category, products, search]);
  const searchSuggestions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return [];
    return products
      .filter((product) => `${product.name} ${product.category}`.toLowerCase().includes(query))
      .slice(0, 5);
  }, [products, search]);

  const bagCount = bag.reduce((count, item) => count + item.quantity, 0);
  const bagTotal = bag.reduce((total, item) => total + getEffectivePrice(item) * item.quantity, 0);
  const favoriteProducts = products.filter((product) => favorites.includes(product.id));

  useEffect(() => {
    function syncPage() {
      setPage(resolvePage(window.location.pathname));
      if (!window.location.pathname.startsWith("/checkout")) setCheckoutIntent(null);
      if (window.location.pathname.startsWith("/product")) {
        const parts = window.location.pathname.split("/product/");
        setSelectedProductId(parts[1] ? parts[1].replace(/\/$/, "") : "");
      }
    }

    window.addEventListener("popstate", syncPage);
    return () => window.removeEventListener("popstate", syncPage);
  }, []);

  useEffect(() => {
    dispatch(fetchCurrentUser());
  }, [dispatch]);

  const fetchCatalog = useCallback(async () => {
    const { products: catalog } = await apiRequest("/products");
    if (!Array.isArray(catalog)) throw new Error("The catalog response was not valid.");
    return catalog.map(toCatalogProduct);
  }, []);

  const loadCatalog = useCallback(async () => {
    setCatalogStatus("loading");
    try {
      const catalog = await fetchCatalog();
      dispatch(syncCartProducts(catalog));
      setProducts(catalog);
      setCatalogStatus("live");
    } catch {
      setProducts(listingProducts);
      setCatalogStatus("preview");
    }
  }, [dispatch, fetchCatalog]);

  useEffect(() => {
    let isCurrent = true;
    fetchCatalog()
      .then((catalog) => {
        if (!isCurrent) return;
        dispatch(syncCartProducts(catalog));
        setProducts(catalog);
        setCatalogStatus("live");
      })
      .catch(() => {
        if (!isCurrent) return;
        setProducts(listingProducts);
        setCatalogStatus("preview");
      });
    return () => {
      isCurrent = false;
    };
  }, [dispatch, fetchCatalog]);

  useEffect(() => {
    dispatch(setFavorites((auth.user?.wishlist || []).map((product) => (
      typeof product === "string" ? product : product._id || product.id
    )).filter(Boolean)));
  }, [auth.user?.id, auth.user?.wishlist, dispatch]);

  useEffect(() => {
    if (bag.length === 0) dispatch(clearPromotion());
  }, [bag.length, dispatch]);

  useEffect(() => {
    if (!panel) return undefined;
    panelRef.current?.querySelector("button")?.focus();
    function handlePanelKeyDown(event) {
      if (event.key === "Escape") {
        setPanel("");
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = [...panelRef.current.querySelectorAll("button:not(:disabled), a[href], input:not(:disabled)")];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", handlePanelKeyDown);
    return () => {
      document.removeEventListener("keydown", handlePanelKeyDown);
      panelTriggerRef.current?.focus();
    };
  }, [panel]);

  const navigateTo = useCallback((nextPage, resourceId) => {
    const path = {
      home: "/",
      accessories: "/accessories",
      cart: "/cart",
      checkout: "/checkout",
      account: "/account",
      resetPassword: "/reset-password",
      policies: "/policies",
      profile: "/profile",
      owner: "/owner",
      ownerAnalytics: "/owner/analytics",
      ownerProducts: "/owner/products",
      ownerInventory: "/owner/inventory",
      ownerOrders: "/owner/orders",
      ownerCustomers: "/owner/customers",
    }[nextPage] || nextPage;
    const destination = nextPage === "product"
      ? `/product/${resourceId || products[0]?.id || ""}`
      : path;
    if (window.location.pathname !== destination) {
      window.history.pushState({}, "", destination);
    }
    if (nextPage === "product" && resourceId) setSelectedProductId(resourceId);
    if (nextPage !== "checkout") setCheckoutIntent(null);
    setPage(resolvePage(destination));
    setPanel("");
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [products]);

  function selectCategory(nextCategory) {
    setCategory(nextCategory);
    setMobileNavOpen(false);
    if (page !== "home") {
      navigateTo("home");
    } else {
      document.getElementById("featured")?.scrollIntoView({ behavior: "smooth" });
    }
  }

  function toggleFavorite(productId) {
    dispatch(toggleFavoriteAction(productId));
    if (auth.user?.role === "customer") {
      const method = favorites.includes(productId) ? "DELETE" : "PUT";
      apiRequest(`/users/wishlist/${productId}`, { method }).catch((error) => {
        dispatch(toggleFavoriteAction(productId));
        dispatch(setAuthError(error.message));
      });
    }
  }

  function addToBag(product) {
    dispatch(addToCart(product));
    if (!panel) panelTriggerRef.current = document.activeElement;
    setPanel("bag");
  }

  function buyNow(product) {
    setCheckoutIntent([product]);
    navigateTo("checkout");
  }

  function togglePanel(name) {
    if (panel === name) {
      setPanel("");
      return;
    }
    panelTriggerRef.current = document.activeElement;
    setPanel(name);
  }

  function changeQuantity(productId, amount) {
    dispatch(changeCartQuantity({ productId, amount }));
  }

  function removeFromBag(productId) {
    dispatch(removeFromCart(productId));
  }

  const selectedProduct = useMemo(() => {
    if (!selectedProductId) return products[0] || null;
    const match = products.find(
      (item) =>
        String(item.id).toLowerCase() === String(selectedProductId).toLowerCase() ||
        String(item._id).toLowerCase() === String(selectedProductId).toLowerCase() ||
        productSlug(item.name) === productSlug(selectedProductId)
    );
    return match || null;
  }, [products, selectedProductId]);

  const screenPageProps = {
    addToBag,
    buyNow,
    bag,
    checkoutItems: checkoutIntent,
    changeQuantity,
    favorites,
    navigate: navigateTo,
    promotion,
    onLogout: () => {
      dispatch(logoutAccount()).then((result) => {
        if (logoutAccount.fulfilled.match(result)) navigateTo("home");
      });
    },
    removeFromBag,
    toggleFavorite,
    products,
    product: selectedProduct,
    catalogStatus,
    onOrderPlaced: (isBuyNow) => {
      dispatch(clearPromotion());
      if (!isBuyNow) dispatch(clearCart());
      setCheckoutIntent(null);
    },
  };

  if (page === "profile" && auth.status !== "authenticated") {
    if (auth.profileStatus === "idle" || auth.profileStatus === "loading") {
      return <main className="account-access" aria-live="polite">Checking your account…</main>;
    }
    return <ScreenPages page="account" {...screenPageProps} />;
  }

  if (["checkout", "account", "resetPassword", "policies", "owner", "ownerAnalytics", "ownerProducts", "ownerInventory", "ownerOrders", "ownerCustomers"].includes(page)) {
    return <ScreenPages page={page} {...screenPageProps} />;
  }

  return (
    <div className="storefront">
      <header className="site-header">
        <div className="header-inner">
          <a className="wordmark" href="/" aria-label="FasGifts home" onClick={(event) => { event.preventDefault(); navigateTo("home"); }}>
            FasGifts
          </a>
          <div
            className="search-pill"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setSearchFocused(false);
            }}
          >
            <Icon name="search" size={16} />
            <input
              aria-label="Search FasGifts"
              aria-controls="search-suggestions"
              aria-expanded={searchFocused && Boolean(search.trim())}
              onFocus={() => setSearchFocused(true)}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && search.trim()) {
                  event.preventDefault();
                  setSearchFocused(false);
                  navigateTo("accessories");
                }
              }}
              placeholder="Search gifts and more"
              type="search"
              value={search}
            />
            {search && (
              <button aria-label="Clear search" onClick={() => setSearch("")} type="button" className="clear-search-btn">
                <Icon name="close" size={14} />
              </button>
            )}
            {searchFocused && search.trim() && (
              <div aria-label="Product suggestions" className="search-suggestions" id="search-suggestions" role="listbox">
                {searchSuggestions.length ? searchSuggestions.map((product) => (
                  <button
                    key={product.id}
                    onClick={() => {
                      setSearchFocused(false);
                      navigateTo("product", product.id);
                    }}
                    role="option"
                    type="button"
                  >
                    <span className="search-suggestion-image">
                      {product.image ? <img alt="" src={product.image} /> : <Icon name="package" size={17} />}
                    </span>
                    <span><strong>{product.name}</strong><small>{product.category}</small></span>
                    <Icon name="arrow" size={14} />
                  </button>
                )) : (
                  <p className="search-suggestions-empty">No matching gifts yet. Press Enter to view results.</p>
                )}
              </div>
            )}
          </div>
          <div className="header-actions">
            <button
              aria-controls="primary-navigation"
              aria-expanded={mobileNavOpen}
              aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              className="mobile-menu-toggle"
              onClick={() => setMobileNavOpen((open) => !open)}
              type="button"
            >
              <Icon name={mobileNavOpen ? "close" : "menu"} size={20} />
            </button>
            {!shoppingAssistantOpen && !["product", "owner", "ownerAnalytics", "ownerProducts", "ownerInventory", "ownerOrders", "ownerCustomers"].includes(page) && (
              <button
                aria-label="Open Gift Finder"
                className="header-gift-finder"
                onClick={() => setShoppingAssistantOpen(true)}
                type="button"
              >
                <Icon name="sparkles" size={16} />
                <span>Gift Finder</span>
              </button>
            )}
            <button
              aria-label={`Wishlist${favorites.length ? `, ${favorites.length} saved` : ""}`}
              className={`icon-button header-icon-btn ${panel === "wishlist" ? "is-active" : ""}`}
              onClick={() => togglePanel("wishlist")}
              type="button"
            >
              <Icon name="heart" size={20} />
              {favorites.length > 0 && <span className="icon-count">{favorites.length}</span>}
            </button>
            <button
              aria-label={`Shopping bag, ${bagCount} items`}
              className={`icon-button header-icon-btn bag-trigger ${panel === "bag" || page === "cart" ? "is-active" : ""}`}
              onClick={() => navigateTo("cart")}
              type="button"
            >
              <Icon name="bag" size={20} />
              {bagCount > 0 && <span className="icon-count">{bagCount}</span>}
            </button>
            <button
              className="icon-button header-icon-btn account-icon-btn"
              onClick={() => navigateTo(auth.status === "authenticated" ? "profile" : "account")}
              aria-label={auth.status === "authenticated" ? "Your profile" : "Account"}
              type="button"
            >
              {auth.user?.picture ? (
                <img
                  src={auth.user.picture}
                  alt={auth.user.fullname || "Profile"}
                  className="header-avatar-img"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                    if (e.currentTarget.nextElementSibling) {
                      e.currentTarget.nextElementSibling.style.display = "inline";
                    }
                  }}
                />
              ) : null}
              <span
                className="header-avatar-initials"
                style={{ display: auth.user?.picture ? "none" : "inline" }}
              >
                {auth.user?.fullname
                  ? auth.user.fullname.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()
                  : <Icon name="account" size={20} />}
              </span>
            </button>
          </div>
          <nav
            aria-label="Primary navigation"
            className={`primary-nav ${mobileNavOpen ? "is-open" : ""}`}
            id="primary-navigation"
          >
            <button
              aria-current={page === "accessories" ? "page" : undefined}
              className={`nav-pill ${page === "accessories" ? "nav-pill--active" : ""}`}
              onClick={() => navigateTo("accessories")}
              type="button"
            >
              Shop all
            </button>
            <button
              aria-current={page === "home" && category === "All gifts" ? "page" : undefined}
              className={`nav-pill ${page === "home" && category === "All gifts" ? "nav-pill--active" : ""}`}
              onClick={() => selectCategory("All gifts")}
              type="button"
            >
              Featured gifts
            </button>
            {categories.slice(0, 5).map(({ name }) => (
              <button
                aria-current={page === "home" && category === name ? "page" : undefined}
                className={`nav-pill ${page === "home" && category === name ? "nav-pill--active" : ""}`}
                key={name}
                onClick={() => selectCategory(name)}
                type="button"
              >
                {name}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {catalogStatus === "preview" && (
        <div className="catalog-notice" role="status">
          <span>Live catalog unavailable. Showing sample products for preview.</span>
          <button onClick={loadCatalog} type="button">Try again</button>
        </div>
      )}

      {page === "accessories" ? (
        <ProductListing
          catalogStatus={catalogStatus}
          favorites={favorites}
          products={products}
          onAddToBag={addToBag}
          onOpenProduct={(productId) => navigateTo("product", productId)}
          onToggleFavorite={toggleFavorite}
          search={search}
        />
      ) : page === "home" ? (
      <main className="page-shell page-shell--home">
        <section className="hero-split hero-corporate" aria-labelledby="hero-title">
          <div className="hero-content">
            <p className="hero-eyebrow">Corporate gifting</p>
            <h1 id="hero-title" className="hero-headline">
              Thoughtful gifts.<br />
              <em>Stronger connections.</em>
            </h1>
            <p className="hero-subheading">
              Mark a milestone, welcome a teammate, or thank a client with gifts chosen to make the moment feel personal.
            </p>
            <div className="hero-cta-group">
              <button
                className="hero-primary-btn"
                onClick={() => navigateTo("accessories")}
                type="button"
              >
                Explore gifts <Icon name="arrow" size={15} />
              </button>
              <button className="gift-finder-button" onClick={() => setShoppingAssistantOpen(true)} type="button">
                <Icon name="sparkles" size={15} /> Ask our Gift Finder
              </button>
            </div>
            <p className="hero-trust-text">
              Curated gifts for teams, clients, and the moments between.
            </p>
          </div>
          <figure className="hero-image-wrap">
            <img
              alt="A carefully wrapped gift ready to be shared"
              className="hero-photo"
              src={editorialImage}
            />
            <figcaption className="hero-caption">Wrapped by hand, sent with care</figcaption>
          </figure>
        </section>

        <section className="curated-section" id="featured" aria-labelledby="curated-title">
          <div className="curated-header">
            <div>
              <h2 id="curated-title" className="curated-title">Gifts worth remembering</h2>
              <p className="curated-subtitle">Considered pieces for the people who make a difference.</p>
            </div>
            <a
              className="curated-view-all"
              href="/accessories"
              onClick={(e) => {
                e.preventDefault();
                navigateTo("accessories");
              }}
            >
              View all
            </a>
          </div>
          {catalogStatus === "loading" ? (
            <div aria-label="Loading gifts" className="product-grid product-grid-skeleton" role="status">
              {Array.from({ length: 4 }, (_, index) => <div className="product-skeleton" key={index} />)}
            </div>
          ) : shownProducts.length > 0 ? (
            <div className="product-grid">
              {shownProducts.slice(0, 4).map((product) => (
                <ProductCard
                  isFavorite={favorites.includes(product.id)}
                  key={product.id}
                  onAddToBag={addToBag}
                  onOpenProduct={() => navigateTo("product", product.id)}
                  onToggleFavorite={toggleFavorite}
                  product={product}
                />
              ))}
            </div>
          ) : (
            <div className="empty-products">
              <p>No gifts are available in this collection right now.</p>
              <button className="text-link" onClick={() => { setSearch(""); setCategory("All gifts"); }} type="button">
                Clear filters
              </button>
            </div>
          )}
        </section>

        <section className="trending-section categories-section" id="collections" aria-labelledby="collections-title">
          <div className="trending-header">
            <div>
              <h2 id="collections-title" className="trending-title">Find your kind of gift</h2>
            </div>
            <button
              className="trending-view-all"
              onClick={() => navigateTo("accessories")}
              type="button"
            >
              Browse all gifts
            </button>
          </div>
          <div className="trending-grid">
            {categories.length ? categories.slice(0, 6).map((item, index) => (
              <button
                className={`collection-card collection-category-card collection-category-card-${index % 3} ${item.image ? "has-image" : "is-typographic"}`}
                key={item.name}
                onClick={() => selectCategory(item.name)}
                type="button"
              >
                {item.image
                  ? <img alt="" className="collection-photo-img" loading="lazy" src={item.image} />
                  : <span className="collection-monogram" aria-hidden="true">{item.name.trim().charAt(0)}</span>}
                <span className="collection-bottom-label">
                  <span className="collection-card-name">{item.name}</span>
                  <span className="collection-card-link">Explore <Icon name="arrow" size={14} /></span>
                </span>
              </button>
            )) : (
              <p className="collection-empty">Categories will appear here when products are available.</p>
            )}
          </div>
        </section>

        <section className="corporate-gifting-section" aria-labelledby="corporate-gifting-title">
          <div className="corporate-gifting-image">
            <img alt="A collection of gifts arranged with care" loading="lazy" src={corporateImage} />
          </div>
          <div className="corporate-gifting-copy">
            <h2 id="corporate-gifting-title">Make appreciation feel personal.</h2>
            <p>Explore the collection for thoughtful ways to welcome, celebrate, and say thank you.</p>
            <div className="corporate-gifting-actions">
              <button className="button button-dark" onClick={() => navigateTo("accessories")} type="button">
                Explore gifts <Icon name="arrow" size={15} />
              </button>
              <button className="gift-finder-button" onClick={() => setShoppingAssistantOpen(true)} type="button">
                <Icon name="sparkles" size={15} /> Ask our Gift Finder
              </button>
            </div>
          </div>
        </section>
      </main>
      ) : (
        <ScreenPages page={page} {...screenPageProps} />
      )}

      {["home", "accessories", "product", "cart"].includes(page) && (
        <footer className="storefront-footer">
          <div className="footer-brand-column">
            <a className="footer-brand" href="/" onClick={(e) => { e.preventDefault(); navigateTo("home"); }} aria-label="FasGifts home">
              FasGifts
            </a>
            <p className="footer-tagline">Thoughtful gifting for teams, clients, and everyday milestones.</p>
          </div>
          <div className="footer-link-group">
            <span>Explore</span>
            <button onClick={() => navigateTo("accessories")} type="button">All gifts</button>
            <button onClick={() => navigateTo("account")} type="button">My account</button>
            <button onClick={() => navigateTo("policies")} type="button">Store policies</button>
          </div>
          <span className="footer-copy">© FasGifts {new Date().getFullYear()}</span>
        </footer>
      )}

      {!["product", "owner", "ownerAnalytics", "ownerProducts", "ownerInventory", "ownerOrders", "ownerCustomers"].includes(page) && (
        <>
          {shoppingAssistantOpen && (
            <ProductAdvisor
              navigate={navigateTo}
              onClose={() => setShoppingAssistantOpen(false)}
              products={products}
            />
          )}
        </>
      )}

      {panel && (
        <div className="panel-backdrop" onClick={() => setPanel("")}>
          <aside
            aria-label={panel === "bag" ? "Your shopping bag" : "Your wishlist"}
            aria-modal="true"
            className="side-panel"
            onClick={(event) => event.stopPropagation()}
            ref={panelRef}
            role="dialog"
          >
            <div className="panel-heading">
              <h2>{panel === "bag" ? "Your bag" : "Your wishlist"}</h2>
              <button aria-label="Close panel" className="icon-button" onClick={() => setPanel("")} type="button">
                <Icon name="close" size={20} />
              </button>
            </div>
            {panel === "bag" ? (
              bag.length ? (
                <>
                  <div className="panel-items">
                    {bag.map((item) => (
                      <article className="panel-item" key={item.id}>
                        <div className="panel-item-image">
                          {item.image ? <img alt="" src={item.image} /> : <Icon name="package" size={36} />}
                        </div>
                        <div className="panel-item-copy">
                          <h3>{item.name}</h3>
                          <p>
                            {item.discount > 0 && <del>{formatCurrency(item.price)}</del>}
                            {formatCurrency(getEffectivePrice(item))}
                          </p>
                          <div className="quantity-control">
                            <button aria-label={`Remove one ${item.name}`} onClick={() => changeQuantity(item.id, -1)} type="button"><Icon name="minus" size={14} /></button>
                            <span>{item.quantity}</span>
                            <button aria-label={`Add one ${item.name}`} disabled={item.quantity >= getCartQuantityLimit(item)} onClick={() => changeQuantity(item.id, 1)} type="button"><Icon name="plus" size={14} /></button>
                          </div>
                        </div>
                        <span className="panel-item-total">{formatCurrency(getEffectivePrice(item) * item.quantity)}</span>
                      </article>
                    ))}
                  </div>
                  <div className="panel-summary">
                    <div><span>Subtotal</span><strong>{formatCurrency(bagTotal)}</strong></div>
                    <p>Standard delivery is free</p>
                    <button className="button button-dark checkout-button" onClick={() => navigateTo("cart")} type="button">
                        View your bag <Icon name="arrow" size={16} />
                    </button>
                  </div>
                </>
              ) : (
                <div className="panel-empty"><Icon name="bag" size={28} /><p>Your bag is taking a quiet moment.</p><button className="text-link" onClick={() => { setPanel(""); navigateTo("accessories"); }} type="button">Explore the collection</button></div>
              )
            ) : favorites.length ? (
              <div className="panel-items">
                {favoriteProducts.map((item) => (
                  <article className="panel-item" key={item.id}>
                    <div className="panel-item-image">
                      {item.image ? <img alt="" src={item.image} /> : <Icon name="package" size={36} />}
                    </div>
                    <div className="panel-item-copy"><h3>{item.name}</h3><p>{item.discount > 0 && <del>{formatCurrency(item.price)}</del>}{formatCurrency(getEffectivePrice(item))}</p><button className="text-link" onClick={() => addToBag(item)} type="button">Add to bag</button></div>
                    <button aria-label={`Remove ${item.name} from wishlist`} className="icon-button" onClick={() => toggleFavorite(item.id)} type="button"><Icon name="close" size={17} /></button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="panel-empty"><Icon name="heart" size={28} /><p>Keep the things you love close.</p><button className="text-link" onClick={() => { setPanel(""); navigateTo("accessories"); }} type="button">Find your favorites</button></div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

export default App;
