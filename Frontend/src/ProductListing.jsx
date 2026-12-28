import { useMemo, useState } from "react";
import Icon from "./components/Icon.jsx";
import formatCurrency from "./currency.js";
import { getDiscountPercent, getEffectivePrice } from "./pricing.js";

const filterGroups = {
  price: ["Under ₹100", "₹100–₹250", "Over ₹250"],
};

const priceMatches = {
  "Under ₹100": (price) => price < 100,
  "₹100–₹250": (price) => price >= 100 && price <= 250,
  "Over ₹250": (price) => price > 250,
};

function ProductTile({ product, isFavorite, onToggleFavorite, onQuickAdd, onOpenProduct }) {
  const discount = getDiscountPercent(product);
  return (
    <article className="listing-product-card">
      <div className={`listing-product-image ${product.tile ? `tile-${product.tile}` : ""}`}>
        <button aria-label={`View ${product.name}`} className="listing-product-image-open" onClick={onOpenProduct} type="button">
          {product.image ? (
            <img alt="" loading="lazy" src={product.image} />
          ) : (
            <div className="tile-copy">
              <span>{product.category}</span>
              <strong>{product.name}</strong>
              <i aria-hidden="true">{product.name.trim().charAt(0)}</i>
            </div>
          )}
        </button>
        {product.badge && (
          <span className={`product-badge ${product.badge === "Sale" ? "product-badge--sale" : ""}`}>
            {product.badge}
          </span>
        )}
        <button
          aria-label={`${isFavorite ? "Remove" : "Add"} ${product.name} ${isFavorite ? "from" : "to"} wishlist`}
          aria-pressed={isFavorite}
          className={`icon-button listing-favorite ${isFavorite ? "is-favorite" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(product.id);
          }}
          type="button"
        >
          <Icon name="heart" size={17} />
        </button>
        <button
          className="listing-quick-add"
          disabled={product.stock <= 0}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAdd(product);
          }}
          type="button"
        >
          {product.stock <= 0 ? "Sold out" : <>Quick add <Icon name="plus" size={15} /></>}
        </button>
      </div>
      <div className="listing-product-meta">
        <div>
          <p>{product.category}</p>
          <button
            className="listing-product-name"
            onClick={(e) => {
              e.stopPropagation();
              onOpenProduct();
            }}
            type="button"
          >
            {product.name}
          </button>
        </div>
        <span className="listing-price">
          {discount > 0 && <del>{formatCurrency(product.price)}</del>}
          {formatCurrency(getEffectivePrice(product))}
        </span>
      </div>
      {discount > 0 && <p className="listing-discount">{discount}% off</p>}
    </article>
  );
}

function FilterSection({ title, name, open, onToggle, children }) {
  return (
    <section className="filter-section">
      <button
        aria-controls={`filter-options-${name}`}
        aria-expanded={open}
        className="filter-section-toggle"
        onClick={() => onToggle(name)}
        type="button"
      >
        {title}
        <Icon className={open ? "filter-chevron is-open" : "filter-chevron"} name="chevronDown" size={16} />
      </button>
      {open && <div className="filter-section-content" id={`filter-options-${name}`}>{children}</div>}
    </section>
  );
}

export default function ProductListing({
  search,
  favorites,
  onToggleFavorite,
  onAddToBag,
  onOpenProduct,
  products = [],
  catalogStatus = "live",
}) {
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedPrice, setSelectedPrice] = useState("");
  const [selectedColors, setSelectedColors] = useState([]);
  const [inStock, setInStock] = useState(false);
  const [handFinished, setHandFinished] = useState(false);
  const [sort, setSort] = useState("featured");
  const [view, setView] = useState("grid");
  const [filtersVisible, setFiltersVisible] = useState(() => window.matchMedia("(min-width: 761px)").matches);
  const [openSections, setOpenSections] = useState({
    category: true,
    price: true,
    color: true,
    availability: true,
  });
  const categories = useMemo(
    () => [...new Set(products.map((product) => product.category?.trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
    [products],
  );
  const colors = useMemo(
    () => [...new Set(products.map((product) => product.color?.trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
    [products],
  );

  const visibleProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = products.filter((product) => {
      const matchesCategory =
        selectedCategories.length === 0 ||
        selectedCategories.some((category) => category.toLowerCase() === product.category?.trim().toLowerCase());
      const price = Number(product.price);
      const matchesPrice =
        !selectedPrice || (Number.isFinite(price) && priceMatches[selectedPrice](price));
      const matchesColor =
        selectedColors.length === 0 || selectedColors.includes(product.color);
      const matchesStock = !inStock || product.inStock;
      const matchesHandwork = !handFinished || product.handFinished;
      const matchesSearch =
        !query || `${product.name} ${product.category}`.toLowerCase().includes(query);
      return (
        matchesCategory &&
        matchesPrice &&
        matchesColor &&
        matchesStock &&
        matchesHandwork &&
        matchesSearch
      );
    });

    if (sort === "price-low") return filtered.sort((a, b) => a.price - b.price);
    if (sort === "price-high") return filtered.sort((a, b) => b.price - a.price);
    if (sort === "newest") return filtered.reverse();
    return filtered;
  }, [handFinished, inStock, products, search, selectedCategories, selectedColors, selectedPrice, sort]);

  const activeFilters = [
    ...selectedCategories,
    ...(selectedPrice ? [selectedPrice] : []),
    ...selectedColors,
    ...(!inStock ? [] : ["In stock"]),
    ...(!handFinished ? [] : ["Hand-finished"]),
  ];

  function toggleSection(name) {
    setOpenSections((current) => ({ ...current, [name]: !current[name] }));
  }

  function toggleValue(values, setValues, value) {
    setValues((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  function clearFilters() {
    setSelectedCategories([]);
    setSelectedPrice("");
    setSelectedColors([]);
    setInStock(false);
    setHandFinished(false);
  }

  function removeFilter(value) {
    if (value === "In stock") setInStock(false);
    else if (value === "Hand-finished") setHandFinished(false);
    else if (value === selectedPrice) setSelectedPrice("");
    else {
      setSelectedCategories((current) => current.filter((item) => item !== value));
      setSelectedColors((current) => current.filter((item) => item !== value));
    }
  }

  function handleToolbarCategory(value) {
    setSelectedCategories(value === "all" ? [] : [value]);
  }

  return (
    <main className="page-shell listing-shell">
      <nav aria-label="Breadcrumb" className="listing-breadcrumb">
        <a href="/">Home</a>
        <Icon name="chevronRight" size={14} />
        <span aria-current="page">All gifts</span>
      </nav>

      <section className="listing-heading">
        <div>
          <h1>{search.trim() ? `Search results for “${search.trim()}”` : "All gifts"}</h1>
          <p className="listing-description">Thoughtful pieces for the people and moments that matter.</p>
        </div>
        <span aria-live="polite" className="listing-count">
          {catalogStatus === "loading" ? "Loading gifts…" : `${visibleProducts.length} ${visibleProducts.length === 1 ? "gift" : "gifts"}`}
        </span>
      </section>

      <div className="listing-toolbar">
        <button
          aria-expanded={filtersVisible}
          className={`filter-toggle ${filtersVisible ? "is-selected" : ""}`}
          onClick={() => setFiltersVisible((current) => !current)}
          type="button"
        >
          <Icon name="sliders" size={16} />
          Filters
          {activeFilters.length > 0 && <span className="toolbar-filter-count">{activeFilters.length}</span>}
        </button>
        <div className="listing-toolbar-controls">
          <label className="listing-select-wrap">
            <span className="sr-only">Category</span>
            <select
              aria-label="Category"
              onChange={(event) => handleToolbarCategory(event.target.value)}
              value={selectedCategories.length === 1 ? selectedCategories[0] : "all"}
            >
              <option value="all">All categories</option>
              {categories.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <Icon name="chevronDown" size={14} />
          </label>
          <label className="listing-select-wrap price-select">
            <span className="sr-only">Price</span>
            <select
              aria-label="Price"
              onChange={(event) => setSelectedPrice(event.target.value)}
              value={selectedPrice}
            >
              <option value="">Any price</option>
              {filterGroups.price.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <Icon name="chevronDown" size={14} />
          </label>
          <label className="listing-select-wrap sort-select">
            <span className="sr-only">Sort products</span>
            <select aria-label="Sort products" onChange={(event) => setSort(event.target.value)} value={sort}>
              <option value="featured">Featured</option>
              <option value="newest">Newest</option>
              <option value="price-low">Price: low to high</option>
              <option value="price-high">Price: high to low</option>
            </select>
            <Icon name="chevronDown" size={14} />
          </label>
          <div aria-label="Product view" className="view-toggle">
            <button
              aria-label="Grid view"
              aria-pressed={view === "grid"}
              className={view === "grid" ? "is-active" : ""}
              onClick={() => setView("grid")}
              type="button"
            >
              <Icon name="grid" size={15} />
            </button>
            <button
              aria-label="Compact view"
              aria-pressed={view === "compact"}
              className={view === "compact" ? "is-active" : ""}
              onClick={() => setView("compact")}
              type="button"
            >
              <Icon name="list" size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className={`listing-layout ${filtersVisible ? "has-filters" : "listing-layout--wide"}`}>
        {filtersVisible && (
          <button
            aria-label="Close filters"
            className="listing-filter-backdrop"
            onClick={() => setFiltersVisible(false)}
            type="button"
          />
        )}
        {filtersVisible && (
          <aside aria-label="Product filters" className="listing-sidebar">
            <div className="sidebar-heading">
              <h2>Refine by</h2>
              <button onClick={clearFilters} type="button">Clear all</button>
              <button
                aria-label="Close filters"
                className="filter-drawer-close"
                onClick={() => setFiltersVisible(false)}
                type="button"
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <FilterSection name="category" title="Category" open={openSections.category} onToggle={toggleSection}>
              {categories.map((item) => (
                <label className="filter-choice" key={item}>
                  <input
                    checked={selectedCategories.includes(item)}
                    onChange={() => toggleValue(selectedCategories, setSelectedCategories, item)}
                    type="checkbox"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </FilterSection>

            <FilterSection name="price" title="Price" open={openSections.price} onToggle={toggleSection}>
              {filterGroups.price.map((item) => (
                <label className="filter-choice" key={item}>
                  <input
                    checked={selectedPrice === item}
                    name="price"
                    onChange={() => setSelectedPrice(selectedPrice === item ? "" : item)}
                    type="radio"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </FilterSection>

            <FilterSection name="color" title="Color" open={openSections.color} onToggle={toggleSection}>
              <div aria-label="Filter by color" className="color-options">
                {colors.map((item) => (
                  <button
                    aria-label={`${item}${selectedColors.includes(item) ? ", selected" : ""}`}
                    aria-pressed={selectedColors.includes(item)}
                    className={`color-swatch swatch-${item.toLowerCase()} ${selectedColors.includes(item) ? "is-selected" : ""}`}
                    key={item}
                    onClick={() => toggleValue(selectedColors, setSelectedColors, item)}
                    title={item}
                    type="button"
                  />
                ))}
              </div>
              {selectedColors.length > 0 && (
                <p className="color-selection">{selectedColors.join(", ")}</p>
              )}
            </FilterSection>

            {catalogStatus === "live" && (
              <FilterSection name="availability" title="Availability" open={openSections.availability} onToggle={toggleSection}>
                <label className="filter-choice">
                  <input checked={inStock} onChange={(event) => setInStock(event.target.checked)} type="checkbox" />
                  <span>In stock</span>
                </label>
                <label className="filter-choice">
                  <input checked={handFinished} onChange={(event) => setHandFinished(event.target.checked)} type="checkbox" />
                  <span>Hand-finished</span>
                </label>
              </FilterSection>
            )}

          </aside>
        )}

        <section aria-label="Gift products" className="listing-results">
          <div className="results-toolbar">
            {activeFilters.length > 0 ? (
              <div className="active-filter-chips">
                {activeFilters.map((filter) => (
                  <button className="filter-chip" key={filter} onClick={() => removeFilter(filter)} type="button">
                    {filter}<Icon name="close" size={12} />
                  </button>
                ))}
                <button className="filter-clear-link" onClick={clearFilters} type="button">Clear all</button>
              </div>
            ) : <span className="results-hint">The full collection</span>}
            <span className="showing-count">{visibleProducts.length} of {products.length}</span>
          </div>

          {catalogStatus === "loading" ? (
            <div aria-label="Loading gifts" className="listing-product-grid listing-product-grid-skeleton" role="status">
              {Array.from({ length: 6 }, (_, index) => <div className="listing-product-skeleton" key={index} />)}
            </div>
          ) : visibleProducts.length > 0 ? (
            <div className={`listing-product-grid ${view === "compact" ? "is-compact" : ""}`}>
              {visibleProducts.map((product) => (
                <ProductTile
                  isFavorite={favorites.includes(product.id)}
                  key={product.id}
                  onQuickAdd={onAddToBag}
                  onOpenProduct={() => onOpenProduct(product.id)}
                  onToggleFavorite={onToggleFavorite}
                  product={product}
                />
              ))}
            </div>
          ) : (
            <div className="listing-no-results">
              <span className="empty-results-mark" aria-hidden="true"><Icon name="search" size={20} /></span>
              <h2>No gifts found</h2>
              <p>Try another search or broaden your filters.</p>
              <button className="button button-dark" onClick={clearFilters} type="button">Clear filters</button>
            </div>
          )}

          <p className="listing-bottom-note">Showing {visibleProducts.length} gifts from the collection</p>
        </section>
      </div>
    </main>
  );
}
