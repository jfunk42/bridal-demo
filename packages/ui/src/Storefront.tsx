import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  API_BASE, api, defaultFilters, fabrics, filterProducts, findNearbyGowns, money, productImage, silhouettes, storefrontLinks,
  type CartItem, type Catalog, type Filters, type LocationMatch, type Order, type Product
} from "@bridal-demo/core";

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
    heart: <path d="M20.5 5.5a5 5 0 0 0-7.1 0L12 7l-1.4-1.5a5 5 0 0 0-7.1 7.1L12 21l8.5-8.4a5 5 0 0 0 0-7.1Z" />,
    bag: <><path d="M5 7h14l1 14H4L5 7Z" /><path d="M8 8V6a4 4 0 0 1 8 0v2" /></>,
    arrow: <path d="M3 12h17m-6-6 6 6-6 6" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    check: <path d="m5 12 4 4L19 6" />,
    tune: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="currentColor" /><circle cx="15" cy="17" r="2" fill="currentColor" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" /></>,
    grid: <><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" /></>,
    box: <><path d="m3 7 9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5M12 12v10" /></>
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] ?? paths.arrow}</svg>;
}

export function Modal({ open, onClose, children, className = "" }: { open: boolean; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open && ref.current?.open) ref.current.close();
  }, [open]);
  return <dialog ref={ref} className={className} onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <button className="icon-button dialog-close" onClick={onClose} aria-label="Close dialog"><Icon name="close" /></button>
    {children}
  </dialog>;
}

export function Storefront({ initialCatalog, variant, apiBase = API_BASE, publicDemo = false }: {
  initialCatalog: Catalog;
  variant: "retail" | "editorial";
  apiBase?: string;
  publicDemo?: boolean;
}) {
  const links = storefrontLinks(publicDemo);
  const [catalog, setCatalog] = useState(initialCatalog);
  const [filters, setFilters] = useState<Filters>({ ...defaultFilters });
  const [favorites, setFavorites] = useState<string[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selected, setSelected] = useState<Product | null>(null);
  const [size, setSize] = useState("8");
  const [color, setColor] = useState("Ivory");
  const [bagOpen, setBagOpen] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [mobileFilters, setMobileFilters] = useState(false);
  const [origin, setOrigin] = useState<LocationMatch | null>(null);
  const [address, setAddress] = useState("");
  const [radiusKm, setRadiusKm] = useState(100);
  const [nearbyError, setNearbyError] = useState("");
  const [locating, setLocating] = useState(false);
  const locationRequest = useRef(0);
  const brand = variant === "retail" ? "IVORY & FORM" : "aisle / archive";
  const storageKey = `bridal-favorites-${variant}`;
  const filteredProducts = filterProducts(catalog.products, filters, favorites);
  const nearbyProducts = origin ? findNearbyGowns(filteredProducts, origin, radiusKm) : null;
  const products = nearbyProducts ?? filteredProducts;
  const fabricOptions = Array.from(new Set([...fabrics, ...catalog.products.map(product => product.fabric)])).sort();
  const cartTotal = cart.reduce((total, item) => total + (catalog.products.find(product => product.id === item.productId)?.price ?? 0) * item.quantity, 0);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(saved) && saved.every(item => typeof item === "string")) setFavorites(saved);
      else setNotice("Saved favorites could not be read. You can start a new list.");
    } catch { setNotice("Browser storage is unavailable. Favorites will last for this visit."); }
  }, [storageKey]);
  useEffect(() => () => { locationRequest.current += 1; }, []);

  const clearNearby = () => {
    locationRequest.current += 1; setOrigin(null); setLocating(false); setNearbyError("");
  };
  const locate = () => {
    const request = ++locationRequest.current;
    setNearbyError(""); setOrigin(null);
    if (!navigator.geolocation) { setNearbyError("Geolocation is unavailable. Enter an address or ZIP code below instead."); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(position => {
      if (request !== locationRequest.current) return;
      const { latitude, longitude } = position.coords;
      setOrigin({ latitude, longitude, formattedAddress: "your current location" }); setLocating(false); setFilters(previous => ({ ...previous, readyOnly: false }));
    }, reason => {
      if (request !== locationRequest.current) return;
      setLocating(false);
      setNearbyError(reason.code === 1 ? "Location permission denied. Enter an address or ZIP code below instead." : "Your location could not be determined. Enter an address or ZIP code below instead.");
    }, { timeout: 10000, maximumAge: 60000 });
  };
  const useAddress = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const request = ++locationRequest.current;
    setLocating(true); setNearbyError(""); setOrigin(null);
    try {
      const location = await api<LocationMatch>("/geocode", { method: "POST", body: JSON.stringify({ address: address.trim() }) }, apiBase);
      if (request !== locationRequest.current) return;
      setOrigin(location); setFilters(previous => ({ ...previous, readyOnly: false }));
    } catch (reason) {
      if (request === locationRequest.current) setNearbyError(reason instanceof Error ? reason.message : "The address could not be found.");
    } finally { if (request === locationRequest.current) setLocating(false); }
  };
  const toggleNearby = () => {
    if (origin || locating) clearNearby();
    else if (address.trim()) void useAddress();
    else locate();
  };

  const filter = <K extends keyof Filters>(key: K, value: Filters[K]) => setFilters(previous => ({ ...previous, [key]: value }));
  const favorite = (id: string) => {
    const updated = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id];
    setFavorites(updated);
    try { localStorage.setItem(storageKey, JSON.stringify(updated)); }
    catch { setNotice("Your favorite is saved for this visit; browser storage is unavailable."); }
  };
  const view = (product: Product) => {
    setSelected(product); setSize(product.sizes.includes("8") ? "8" : product.sizes[0] ?? "");
    setColor(product.colors[0] ?? ""); setError("");
  };
  const add = () => {
    if (!selected) return;
    if (!selected.sizes.includes(size) || !selected.colors.includes(color)) {
      setError("A listed size and color are required. Contact the showroom if these details are missing."); return;
    }
    const quantity = cart.filter(item => item.productId === selected.id).reduce((total, item) => total + item.quantity, 0);
    if (quantity >= Math.min(selected.stock, 5)) { setError("You have reached the available quantity for this gown."); return; }
    const index = cart.findIndex(item => item.productId === selected.id && item.size === size && item.color === color);
    setCart(previous => index < 0
      ? [...previous, { productId: selected.id, quantity: 1, size, color }]
      : previous.map((item, position) => position === index ? { ...item, quantity: item.quantity + 1 } : item));
    setSelected(null); setOrder(null); setBagOpen(true);
  };
  const checkout = async () => {
    if (publicDemo) { setError("Enquiries are available only in the local demo."); return; }
    setBusy(true); setError("");
    try {
      const result = await api<Order>("/orders", { method: "POST", body: JSON.stringify({ items: cart, storefront: variant === "retail" ? "remix" : "next" }) }, apiBase);
      setOrder(result); setCart([]);
      try { setCatalog(await api<Catalog>("/catalog", {}, apiBase)); }
      catch { setNotice("Your enquiry was saved, but stock could not refresh. Reload before sending another enquiry."); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The enquiry could not be completed."); }
    finally { setBusy(false); }
  };

  return <div className={`storefront theme-${variant}`}>
    <a className="skip-link" href="#collection">Skip to collection</a>
    <div className="demo-strip"><span>THE BRIDAL EDIT <span className="demo-dot">/</span> A shared-catalog concept</span><div className="demo-links"><a href={links.remix} aria-current={variant === "retail" ? "page" : undefined}>Retail</a><a href={links.nuxt}>Atelier</a><a href={links.next} aria-current={variant === "editorial" ? "page" : undefined}>Editorial</a>{links.studio && <a href={links.studio}>Open studio <span aria-hidden="true">&#8599;</span></a>}</div></div>
    <div className="announcement">{catalog.settings.announcement}</div>
    <header className="shop-header">
      <a href={variant === "retail" ? links.remix : links.next} className="wordmark">{brand}<span>{variant === "retail" ? "THE BRIDAL COLLECTIVE" : "objects of a beautiful beginning"}</span></a>
      {variant === "retail" && <label className="header-search"><Icon name="search" size={18} /><input type="search" aria-label="Search the edit" placeholder="Find something lovely" value={filters.search} onChange={event => filter("search", event.target.value)} /><a href="#collection" aria-label="Browse search results"><Icon name="arrow" size={16} /></a></label>}
      <nav className="main-nav" aria-label="Collections">
        <a href="#collection" className="active" onClick={() => setFilters({ ...defaultFilters })}>{variant === "retail" ? "The wedding edit" : "Quick ship"}</a>
        <button onClick={() => { filter("readyOnly", false); document.querySelector("#collection")?.scrollIntoView({ behavior: "smooth" }); }}>All gowns</button>
        {variant === "retail" && <a href="#the-edit">By way of inspiration</a>}
        <button onClick={() => setInfo("Every silhouette, every story")}>{variant === "retail" ? "Notes from the studio" : "Our approach"}</button>
        <button onClick={() => setInfo("Finding your fit")}>Size guide</button>
      </nav>
      <div className="header-actions">
        <button className={`icon-button ${filters.favoritesOnly ? "is-favorite" : ""}`} onClick={() => { filter("favoritesOnly", !filters.favoritesOnly); document.querySelector("#collection")?.scrollIntoView({ behavior: "smooth" }); }} aria-label="Show favorites"><Icon name="heart" /><span className="count">{favorites.length}</span></button>
        <button className="icon-button" onClick={() => { setBagOpen(true); setError(""); }} aria-label="Open shopping bag"><Icon name="bag" /><span className="count">{cart.reduce((sum, item) => sum + item.quantity, 0)}</span></button>
      </div>
    </header>
    <main>
      {variant === "retail" && <div className="season-note"><span>THE WEDDING NOTEBOOK</span><p>A collection for the beautifully unexpected.</p><span>VOL. 01 / THE BEGINNING</span></div>}
      <section className="hero">
        <div className="hero-copy"><span className="eyebrow">{variant === "retail" ? "FOR A DAY UNLIKE ANY OTHER" : "THE READY-TO-WED COLLECTION / VOL. 01"}</span>
          <h1>{variant === "retail" ? <>A little<br /><em>out of the</em><br />ordinary.</> : <>A moment,<br /><em>made yours.</em></>}</h1>
          <p>{variant === "retail" ? "A little romance. A little possibility. Discover gowns for a celebration that feels entirely your own." : "Beautiful beginnings don't have to wait. Discover thoughtfully chosen gowns, ready for your next chapter."}</p>
          <a className="button primary" href="#collection">{variant === "retail" ? "Explore the wedding edit" : "Find your dress"} <Icon name="arrow" size={18} /></a>
          <div className="hero-footnote"><span className="small-star" aria-hidden="true">&#10023;</span> Ready to leave our studio in {catalog.settings.shippingDays} days</div>
        </div>
        <div className="hero-art" aria-label="Original illustrations from the collection">
          <div className="hero-image hero-image-back"><img src={`${apiBase}/media/study-${variant === "retail" ? 6 : 1}.svg`} alt={variant === "retail" ? "Airy chiffon gown illustrated in a sage-colored studio" : "Botanical lace bridal gown illustration"} /></div>
          <div className="hero-image hero-image-front"><img src={`${apiBase}/media/study-${variant === "retail" ? 4 : 0}.svg`} alt={variant === "retail" ? "Floral tulle gown illustration in an architectural studio" : "Satin bridal gown illustration in an architectural studio"} /></div>
          <span className="hero-art-caption">{variant === "retail" ? <>A story only<br />you can tell.</> : <>Considered details.<br />Unforgettable feeling.</>}</span>
          <span className="art-edition">STUDIO STUDIES &mdash; 2026</span>
        </div>
      </section>
      <div className="benefit-bar"><span><Icon name="box" size={18} /> Ships in {catalog.settings.shippingDays} days</span><span><Icon name="heart" size={18} /> Made for sizes 0&ndash;28</span><span><Icon name="sun" size={18} /> A little less waiting, a lot more magic</span></div>
      {variant === "retail" && <section id="the-edit" className="discovery-edit" aria-labelledby="discovery-heading">
        <div className="discovery-heading"><span className="eyebrow">FOLLOW YOUR OWN THREAD</span><h2 id="discovery-heading">There&apos;s more than one way to say <em>yes.</em></h2></div>
        <div className="discovery-grid">
          <a href="#collection" onClick={() => setFilters({ ...defaultFilters, fabric: "Lace" })}><img src={`${apiBase}/media/study-1.svg`} alt="Botanical lace gown study" loading="lazy" width="600" height="800" /><div><span className="eyebrow">THE ROMANTIC</span><h3>In full bloom</h3><span className="discovery-link">Discover lace <Icon name="arrow" size={16} /></span></div></a>
          <a href="#collection" onClick={() => setFilters({ ...defaultFilters, fabric: "Satin" })}><img src={`${apiBase}/media/study-0.svg`} alt="Sculptural satin gown study" loading="lazy" width="600" height="800" /><div><span className="eyebrow">THE MODERN MUSE</span><h3>Less, but lovely</h3><span className="discovery-link">Meet satin <Icon name="arrow" size={16} /></span></div></a>
          <a href="#collection" onClick={() => setFilters({ ...defaultFilters, silhouette: ["Ball gown"] })}><img src={`${apiBase}/media/study-2.svg`} alt="Full-skirted mikado gown study" loading="lazy" width="600" height="800" /><div><span className="eyebrow">THE GRAND GESTURE</span><h3>A little more magic</h3><span className="discovery-link">Explore ball gowns <Icon name="arrow" size={16} /></span></div></a>
        </div>
      </section>}
      <section id="collection" className="collection">
        <div className="breadcrumbs">Home <span>/</span> Bridal <span>/</span> Quick ship</div>
        <div className="collection-heading"><div><span className="eyebrow">YOUR FOREVER STARTS HERE</span><h2>{catalog.settings.collectionTitle}</h2><p>Exceptional gowns. A shorter wait. Entirely you.</p></div><div className="collection-mark" aria-hidden="true">a love<br /><em>on time.</em></div></div>
        {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notice"><Icon name="close" size={16} /></button></div>}
        <section className="nearby-panel" aria-labelledby="nearby-title">
          <div><span className="eyebrow">TRY IT ON, CLOSER TO HOME</span><h3 id="nearby-title">Find gown near me</h3><p>Discover in-stock samples at showrooms with a known location. Contact the showroom to confirm sample availability before visiting.</p></div>
          <div className="nearby-controls"><button className="button primary" onClick={locate} disabled={locating}>{locating ? "Finding your location..." : "Use my location"}</button><label className="field-label">Search radius<select aria-label="Search radius" value={radiusKm} onChange={event => setRadiusKm(Number(event.target.value))}>{[25, 50, 100, 250, 500].map(value => <option key={value} value={value}>{value} km</option>)}</select></label><button className="text-button" onClick={clearNearby}>Clear nearby</button></div>
          <form className="nearby-address-form" onSubmit={useAddress}><label className="field-label">Address or ZIP code<input type="text" required minLength={2} maxLength={500} placeholder="e.g. 84003 or a street address" value={address} onChange={event => { setAddress(event.target.value); clearNearby(); }} /></label><button className="button secondary" disabled={locating}>{locating ? "Finding location..." : "Search nearby"}</button></form>
          <p className="location-help">Address searches are sent to <span className="google-attribution" translate="no">Google Maps</span> only when you search. ZIP codes use an approximate area centre; your search is not saved.</p>
          {nearbyError && <p className="error" role="alert">{nearbyError}</p>}
          {origin && <p className="nearby-status" role="status">Nearest samples within {radiusKm} km of {origin.formattedAddress}. {products.length} matching gowns. Nearest first; other collection filters still apply.</p>}
        </section>
        <div className="catalog-toolbar">
          <div><button className="filter-toggle" onClick={() => setMobileFilters(!mobileFilters)} aria-expanded={mobileFilters}><Icon name="tune" size={17} /> Filters</button><span className="results-count">{products.length} gowns to fall for</span></div>
          {origin ? <span className="results-count">Nearest first</span> : <label className="sort-label">Sort by <select aria-label="Sort gowns" value={filters.sort} onChange={event => filter("sort", event.target.value)}><option value="featured">Featured</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="name">Name</option></select></label>}
        </div>
        <div className="catalog-layout">
          <aside className={`filters ${mobileFilters ? "filters-open" : ""}`} aria-label="Filter gowns">
            <label className="search-field"><Icon name="search" size={17} /><input type="search" placeholder="Find your favorite..." aria-label="Search gowns" value={filters.search} onChange={event => filter("search", event.target.value)} /></label>
            <div><label className="check-label"><input type="checkbox" checked={!!origin || locating} onChange={toggleNearby} /> Near me</label>
            <label className="check-label quick-filter"><input type="checkbox" checked={filters.readyOnly} onChange={event => filter("readyOnly", event.target.checked)} /> Ready to ship only</label></div>
            <fieldset><legend>Silhouette</legend>{silhouettes.map(value => <label className="check-label" key={value}><input type="checkbox" checked={filters.silhouette.includes(value)} onChange={event => filter("silhouette", event.target.checked ? [...filters.silhouette, value] : filters.silhouette.filter(item => item !== value))} />{value}</label>)}</fieldset>
            <fieldset><legend>Fabric &amp; feeling</legend><select aria-label="Filter by fabric" value={filters.fabric} onChange={event => filter("fabric", event.target.value)}><option value="">All fabrics</option>{fabricOptions.map(value => <option key={value}>{value}</option>)}</select></fieldset>
            <fieldset><legend>Your budget</legend><label className="range-label">Up to {money(filters.maxPrice)}<input aria-label="Maximum price" type="range" min="90000" max="300000" step="10000" value={filters.maxPrice} onChange={event => filter("maxPrice", Number(event.target.value))} /></label></fieldset>
            <button className="text-button clear-filters" onClick={() => setFilters({ ...defaultFilters })}>Clear all filters</button>
            <div className="stylist-note"><span className="eyebrow">A NOTE FROM THE STUDIO</span><p>The right dress feels like a little more <em>you.</em></p><button className="text-button" onClick={() => setInfo("Finding your fit")}>Let&apos;s find your fit <span aria-hidden="true">&rarr;</span></button></div>
          </aside>
          <div className="products-area">
            {(filters.silhouette.length > 0 || filters.favoritesOnly || filters.fabric) && <div className="active-filters">
              {filters.silhouette.map(value => <button key={value} aria-label={`Remove ${value} filter`} onClick={() => filter("silhouette", filters.silhouette.filter(item => item !== value))}>{value} &times;</button>)}
              {filters.fabric && <button onClick={() => filter("fabric", "")}>{filters.fabric} &times;</button>}
              {filters.favoritesOnly && <button onClick={() => filter("favoritesOnly", false)}>Saved gowns &times;</button>}
            </div>}
            <div className="product-grid">
              {products.map((product, index) => <article className="product-card" key={product.id}>
                <div className="product-visual">
                  <button className="product-image-button" onClick={() => view(product)} aria-label={`View ${product.name}`}><img src={productImage(product, apiBase)} alt={`${product.name}, an illustrated ${product.fabric.toLowerCase()} ${product.silhouette.toLowerCase()} gown`} loading={index > 3 ? "lazy" : "eager"} width="600" height="800" /></button>
                  <span className="product-badge">{product.compareAt ? "A lovely little saving" : product.featured ? "The favorites edit" : product.readyToShip && product.stock > 0 ? "Ready to ship" : product.sample ? "Try-on sample" : "The collection"}</span>
                  <button className={`favorite-button ${favorites.includes(product.id) ? "is-favorite" : ""}`} onClick={() => favorite(product.id)} aria-label={`${favorites.includes(product.id) ? "Unsave" : "Save"} ${product.name}`} aria-pressed={favorites.includes(product.id)}><Icon name="heart" size={18} /></button>
                  <button className="quick-view" onClick={() => view(product)}>Meet {product.name} <Icon name="arrow" size={16} /></button>
                </div>
                <div className="product-meta"><div><button className="product-name" onClick={() => view(product)}>{product.name}</button><p>{product.fabric} &middot; {product.silhouette}</p></div><div className="product-price">{money(product.price)}{product.compareAt && <del>{money(product.compareAt)}</del>}</div></div>
                <div className="product-bottom"><span>{product.colors.join(" · ") || "Colors not specified"}</span></div>
                {product.trim && <p className="gown-trim">Trim: {product.trim}</p>}
                {product.showroom && <div className="showroom-summary"><strong>{product.showroom.name}</strong><span>{[product.showroom.address1, product.showroom.address2, product.showroom.city, product.showroom.state, product.showroom.zip, product.showroom.country].filter(Boolean).join(", ") || "Address not available"}</span>{nearbyProducts?.find(item => item.id === product.id) && <b>{nearbyProducts.find(item => item.id === product.id)!.distanceKm.toFixed(1)} km away</b>}<small>Contact the showroom to confirm sample availability.</small></div>}
              </article>)}
            </div>
            {!products.length && <div className="empty-state"><Icon name="search" size={32} /><h3>A little room for possibility.</h3><p>{origin ? "No located, in-stock samples match these filters within your radius. Try a wider radius, change your filters, or clear nearby to browse all gowns." : "No gowns match this combination. Try another silhouette or a little more room in your budget."}</p><button className="button secondary" onClick={() => setFilters({ ...defaultFilters })}>Reset filters</button>{origin && <button className="button secondary" onClick={clearNearby}>Clear nearby</button>}</div>}
            <p className="collection-end">You&apos;ve met the collection. Your story comes next.</p>
          </div>
        </div>
      </section>
      {variant === "retail" ? <section className="retail-story"><div className="retail-story-art"><img src={`${apiBase}/media/study-3.svg`} alt="Minimal crepe bridal gown illustrated in warm afternoon light" loading="lazy" width="600" height="800" /><span>THE ART OF YOUR OWN OCCASION</span></div><div><span className="eyebrow">NOTES FROM IVORY &amp; FORM</span><h2>Made for the way<br /><em>you celebrate.</em></h2><p>A city-hall morning. A garden after dark. Whatever your beginning looks like, there is a little room here for something unexpected.</p><button className="text-button" onClick={() => setInfo("Every silhouette, every story")}>A note from the studio <Icon name="arrow" size={16} /></button></div></section> : <section className="editorial-note"><span className="eyebrow">THE BEAUTY IS IN THE BEGINNING</span><h2>Less waiting.<br /><em>More living in the moment.</em></h2><p>Our quick-ship edit brings together beautiful design and a little more breathing room. Same thoughtful details. A timeline that feels like yours.</p><button className="text-button" onClick={() => setInfo("A shorter wait, beautifully considered")}>The story behind the edit <span aria-hidden="true">&rarr;</span></button></section>}
    </main>
    <footer className="shop-footer"><div className="wordmark">{brand}<span>A BEAUTIFUL BEGINNING</span></div><p>An original storefront concept. All gowns are illustrated.<br />{publicDemo ? "Read-only storefront preview. Manage the collection in the studio." : "Demo enquiries only \u2014 no payment is collected."}</p><div><button onClick={() => setInfo("Finding your fit")}>Fit &amp; sizing</button><button onClick={() => setInfo("A shorter wait, beautifully considered")}>Shipping</button>{links.studio && <a href={links.studio}>Studio admin</a>}</div></footer>

    <Modal open={!!selected} onClose={() => setSelected(null)} className="product-dialog">
      {selected && <div className="detail-location"><p><strong>Colors:</strong> {selected.colors.join(", ") || "Not specified"}<br /><strong>Trim:</strong> {selected.trim || "Not specified"}</p>{selected.showroom && <div className="showroom-summary"><strong>{selected.showroom.name}</strong><span>{[selected.showroom.address1, selected.showroom.address2, selected.showroom.city, selected.showroom.state, selected.showroom.zip, selected.showroom.country].filter(Boolean).join(", ") || "Address not available"}</span>{nearbyProducts?.find(item => item.id === selected.id) && <b>{nearbyProducts.find(item => item.id === selected.id)!.distanceKm.toFixed(1)} km away</b>}<small>Contact the showroom to confirm sample availability before visiting.</small></div>}</div>}
      {selected && <div className="product-detail"><img src={productImage(selected, apiBase)} alt={`Original ${selected.name} gown illustration`} /><div className="detail-copy"><span className="eyebrow">THE QUICK-SHIP COLLECTION</span><h2 id="dress-title">{selected.name}</h2><div className="detail-price">{money(selected.price)} {selected.compareAt && <del>{money(selected.compareAt)}</del>}</div><p>{selected.description}</p><div className="detail-specs"><span>{selected.silhouette}</span><span>{selected.fabric}</span><span>{selected.stock} available</span></div><label className="field-label">Your size<select aria-label="Choose size" value={size} onChange={event => setSize(event.target.value)}>{selected.sizes.map(value => <option key={value}>{value}</option>)}</select></label><label className="field-label">Your shade<select aria-label="Choose color" value={color} onChange={event => setColor(event.target.value)}>{selected.colors.map(value => <option key={value}>{value}</option>)}</select></label>{error && <p role="alert" className="error">{error}</p>}<button className="button primary full-width" onClick={add} disabled={!selected.stock}>Add to bag <Icon name="bag" size={18} /></button><small>Complimentary shipping. Leaves the studio in {catalog.settings.shippingDays} days. This is a demo enquiry, not a purchase.</small></div></div>}
    </Modal>
    <Modal open={bagOpen} onClose={() => setBagOpen(false)} className="bag-dialog">
      <div className="bag-content"><span className="eyebrow">YOUR NEXT CHAPTER</span><h2>{order ? "A beautiful choice." : "Your bag"}</h2>
        {order ? <div className="enquiry-success" role="status"><Icon name="check" size={40} /><h3>Demo enquiry received</h3><p>{order.id}</p><p>You can find it in the studio&apos;s Enquiries tab. No payment or personal information was collected, and no stock is held.</p><button className="button primary" onClick={() => { setBagOpen(false); setOrder(null); }}>Keep discovering</button></div> : <>
          {!cart.length && <p>Your story is still unfolding. Add a gown you love.</p>}
          {cart.map((item, index) => { const product = catalog.products.find(product => product.id === item.productId); return <div className="bag-item" key={`${item.productId}-${item.size}-${item.color}`}><img src={product ? productImage(product, apiBase) : undefined} alt="" /><div><h3>{product?.name ?? "Unavailable gown"}</h3><p>Size {item.size} &middot; {item.color} &middot; Qty {item.quantity}</p><strong>{product ? money(product.price * item.quantity) : "Unavailable"}</strong><button className="text-button" onClick={() => setCart(previous => previous.filter((_, position) => position !== index))} aria-label={`Remove ${product?.name ?? "gown"}`}>Remove</button></div></div>; })}
          {!!cart.length && <><div className="bag-total"><span>Subtotal</span><strong>{money(cartTotal)}</strong></div><p className="fine-print">{publicDemo ? "Public preview only. Enquiry submissions are available in the local demo." : "A non-binding demo enquiry. No payment, email, or stock hold."}</p>{error && <p role="alert" className="error">{error}</p>}<button className="button primary full-width" onClick={checkout} disabled={busy || publicDemo}>{busy ? "Sending..." : "Place demo enquiry"}<Icon name="arrow" size={18} /></button></>}
        </>}
      </div>
    </Modal>
    <Modal open={!!info} onClose={() => setInfo("")} className="info-dialog"><span className="eyebrow">FROM THE STUDIO</span><h2>{info}</h2><p>Explore the edit at your own pace. Select a gown to see its available sizes, colors, fabric, trim, silhouette, and current availability.</p><p>Quick-ship styles leave the studio in approximately {catalog.settings.shippingDays} days. This local demo uses original illustrations and does not accept payments or real appointments.</p><button className="button secondary" onClick={() => setInfo("")}>Back to the collection</button></Modal>
  </div>;
}
