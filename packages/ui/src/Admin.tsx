import { useEffect, useState, type FormEvent } from "react";
import { API_BASE, api as requestApi, fabrics, money, productImage as gownImage, silhouettes, storefrontLinks, type Catalog, type LocationMatch, type Order, type Product, type Settings, type Showroom } from "@bridal-demo/core";
import { Icon, Modal } from "./Storefront.tsx";

type Section = "overview" | "products" | "showrooms" | "orders" | "settings";
type StudioSession = { authenticated: boolean; purchasing?: boolean };
const newProduct = (): Product => ({
  id: "", name: "", description: "", price: 129000, compareAt: null, silhouette: "A-line",
  fabric: "Satin", trim: "", retailerId: "", sizes: ["4", "6", "8", "10", "12", "14", "16"], colors: ["Ivory", "Champagne", "Pearl"],
  stock: 10, readyToShip: true, sample: false, featured: false, published: false, art: 0
});
const newShowroom = (): Showroom => ({
  id: 0, retailerId: "", name: "", address1: "", address2: "", city: "", state: "", zip: "", country: "",
  latitude: null, longitude: null, timeZoneId: ""
});
const located = (showroom: Showroom) => typeof showroom.latitude === "number" && Number.isFinite(showroom.latitude) && Math.abs(showroom.latitude) <= 90 && typeof showroom.longitude === "number" && Number.isFinite(showroom.longitude) && Math.abs(showroom.longitude) <= 180;

export function Admin({ apiBase = API_BASE, hosted = false }: { apiBase?: string; hosted?: boolean }) {
  const api = <T,>(path: string, options: RequestInit = {}) => requestApi<T>(path, options, apiBase);
  const productImage = (product: Product) => gownImage(product, apiBase);
  const links = storefrontLinks(hosted);
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [password, setPassword] = useState("");
  const [section, setSection] = useState<Section>("overview");
  const [products, setProducts] = useState<Product[]>([]);
  const [showrooms, setShowrooms] = useState<Showroom[]>([]);
  const [showroomEditor, setShowroomEditor] = useState<Showroom | null>(null);
  const [showroomLocationLabel, setShowroomLocationLabel] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [editor, setEditor] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("all");

  const load = async () => {
    const [gowns, enquiries, catalog, locations] = await Promise.all([
      api<Product[]>("/products"), api<Order[]>("/orders"), api<Catalog>("/catalog"), api<Showroom[]>("/showrooms")
    ]);
    setProducts(gowns); setOrders(enquiries); setSettings(catalog.settings); setShowrooms(locations);
  };
  useEffect(() => {
    setBusy(true);
    api<StudioSession>("/session").then(async session => {
      setAuthenticated(session.authenticated);
      setPurchasing(session.purchasing === true);
      if (session.authenticated) await load();
    }).catch(reason => {
      setAuthenticated(false); setError(reason instanceof Error ? reason.message : "The studio service is unavailable.");
    }).finally(() => setBusy(false));
  }, []);

  const login = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const session = await api<StudioSession>("/session", { method: "POST", body: JSON.stringify({ password }) });
      setPurchasing(session.purchasing === true);
      setAuthenticated(true); setPassword(""); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not open the studio."); }
    finally { setBusy(false); }
  };
  const logout = async () => {
    try { await api("/session", { method: "DELETE" }); setAuthenticated(false); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Sign-out failed."); }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!editor) return;
    setBusy(true); setError("");
    const { id } = editor;
    const payload = {
      name: editor.name, description: editor.description, price: editor.price, compareAt: editor.compareAt,
      silhouette: editor.silhouette, fabric: editor.fabric, trim: editor.trim ?? "", retailerId: editor.retailerId ?? "",
      sizes: editor.sizes, colors: editor.colors, stock: editor.stock, readyToShip: editor.readyToShip,
      featured: editor.featured, published: editor.published, art: editor.art, sample: editor.sample === true,
      ...(editor.inventoryVersion === undefined ? {} : { inventoryVersion: editor.inventoryVersion })
    };
    try {
      const saved = await api<Product>(id ? `/products/${id}` : "/products", { method: id ? "PATCH" : "POST", body: JSON.stringify(payload) });
      setProducts(previous => id ? previous.map(product => product.id === id ? saved : product) : [...previous, saved]);
      setEditor(null); setNotice("Gown saved. Reload any storefront to see the updated collection.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The gown could not be saved."); }
    finally { setBusy(false); }
  };
  const remove = async (product: Product) => {
    if (!window.confirm(`Remove ${product.name} from this demo catalog? Its remote inventory record and existing enquiry details are retained.`)) return;
    setBusy(true); setError("");
    try {
      await api(`/products/${product.id}`, { method: "DELETE" });
      setProducts(previous => previous.filter(item => item.id !== product.id)); setEditor(null); setNotice("Gown removed.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The gown could not be removed."); }
    finally { setBusy(false); }
  };
  const changeOrder = async (order: Order, status: Order["status"]) => {
    setError(""); setBusy(true);
    try {
      const updated = await api<Order>(`/orders/${order.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      setOrders(previous => previous.map(item => item.id === order.id ? updated : item));
      setNotice(status === "cancelled" ? "Enquiry cancelled. Inventory was not reserved." : "Enquiry status updated.");
      try { setProducts(await api<Product[]>("/products")); }
      catch { setError("Enquiry updated, but inventory could not refresh. Reload the studio."); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The enquiry could not be updated."); }
    finally { setBusy(false); }
  };
  const saveSettings = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      setSettings(await api<Settings>("/settings", { method: "PATCH", body: JSON.stringify(settings) }));
      setNotice("Collection settings saved across all three storefronts.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Settings could not be saved."); }
    finally { setBusy(false); }
  };
  const openShowroom = (showroom: Showroom) => {
    setShowroomEditor({ ...showroom }); setShowroomLocationLabel(located(showroom) ? "Saved showroom location" : ""); setError("");
  };
  const editShowroom = (key: keyof Showroom, value: string) => {
    const changesLocation = ["address1", "city", "state", "zip", "country"].includes(key);
    setShowroomEditor(previous => previous ? { ...previous, [key]: value, ...(changesLocation ? { latitude: null, longitude: null } : {}) } : null);
    if (changesLocation) setShowroomLocationLabel("");
  };
  const lookupShowroom = (showroom: Showroom) => api<LocationMatch>("/geocode", {
    method: "POST",
    body: JSON.stringify({ address: [showroom.address1, showroom.city, showroom.state, showroom.zip, showroom.country].map(value => value.trim()).filter(Boolean).join(", ") })
  });
  const findShowroomLocation = async () => {
    if (!showroomEditor) return;
    setBusy(true); setError(""); setShowroomLocationLabel("");
    setShowroomEditor({ ...showroomEditor, latitude: null, longitude: null });
    try {
      const location = await lookupShowroom(showroomEditor);
      setShowroomEditor({ ...showroomEditor, latitude: location.latitude, longitude: location.longitude });
      setShowroomLocationLabel(location.formattedAddress);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The showroom address could not be found."); }
    finally { setBusy(false); }
  };
  const saveShowroom = async (event: FormEvent) => {
    event.preventDefault();
    if (!showroomEditor) return;
    const { id, retailerId, name, address1, address2, city, state, zip, country, timeZoneId, locationId, version } = showroomEditor;
    setBusy(true); setError("");
    try {
      const { latitude, longitude } = located(showroomEditor) ? showroomEditor : await lookupShowroom(showroomEditor);
      const payload = { retailerId, name, address1, address2, city, state, zip, country, timeZoneId, latitude, longitude,
        ...(locationId === undefined ? {} : { locationId }), ...(version === undefined ? {} : { version }) };
      const saved = await api<Showroom>(id ? `/showrooms/${id}` : "/showrooms", { method: id ? "PATCH" : "POST", body: JSON.stringify(payload) });
      setShowrooms(previous => id ? previous.map(item => item.id === id ? saved : item) : [...previous, saved]);
      setProducts(previous => previous.map(product => product.retailerId === saved.retailerId ? { ...product, showroom: saved } : product));
      setShowroomEditor(null); setNotice("Showroom saved. Reload storefronts to see updated nearby discovery.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The showroom could not be saved."); }
    finally { setBusy(false); }
  };

  if (authenticated === null) return <main className="studio-loading"><span className="studio-logo">B<span>.</span></span><p>Opening your studio...</p></main>;
  if (!authenticated) return <main className="studio-login"><a href={links.remix} className="login-back">&larr; Back to the collection</a><section><span className="studio-logo">B<span>.</span></span><span className="eyebrow">THE BRIDAL EDIT</span><h1>A little behind<br /><em>the beautiful.</em></h1><p>Your collection, content, and celebrations.<br />One thoughtful place to bring them together.</p><form onSubmit={login}><label className="field-label">Studio password<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>{error && <p className="error" role="alert">{error}</p>}<button className="button primary full-width" disabled={busy}>{busy ? "Opening..." : "Enter the studio"}<Icon name="arrow" size={18} /></button></form><small>{hosted ? <>Protected hosted demo. Use the separately provisioned admin password.<br />The local sample password does not work here. Not a production commerce system.</> : <>Local demo password: <code>local-demo</code><br />Override with DEMO_ADMIN_PASSWORD before starting the API. Not a production login system.</>}</small></section><div className="login-art"><img src={`${apiBase}/media/study-4.svg`} alt="Original studio bridal illustration" /><span>Every detail.<br /><em>Considered.</em></span></div></main>;

  const shown = products.filter(product =>
    `${product.name} ${product.description} ${product.fabric} ${product.colors.join(" ")} ${product.trim ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()) &&
    (visibility === "all" || product.published === (visibility === "published"))
  );
  const reserved = orders.filter(order => order.status !== "cancelled").reduce((sum, order) => sum + order.total, 0);
  const published = products.filter(product => product.published).length;
  const navigation: { id: Section; label: string; icon: string }[] = [
    { id: "overview", label: "Overview", icon: "grid" }, { id: "products", label: "Gowns & inventory", icon: "bag" },
    { id: "showrooms", label: "Showrooms", icon: "grid" }, { id: "orders", label: "Enquiries", icon: "box" }, { id: "settings", label: "Collection settings", icon: "tune" }
  ];
  const edit = <K extends keyof Product>(key: K, value: Product[K]) => setEditor(previous => previous ? { ...previous, [key]: value } : null);

  const orderTable = (items: Order[]) => items.length ? <div className="table-scroll"><table className="studio-table"><thead><tr><th>Enquiry</th><th>Gowns</th><th>Experience</th><th>Total</th><th>Status</th></tr></thead><tbody>{items.map(order => <tr key={order.id}><td><strong>{order.id}</strong><small>{new Date(order.createdAt).toLocaleDateString()}</small></td><td>{order.items.map(item => `${item.name} (${item.size})`).join(", ")}</td><td><span className="tag">{order.storefront}</span></td><td>{money(order.total)}</td><td><select aria-label={`Status for ${order.id}`} value={order.status} disabled={busy || order.status === "cancelled"} onChange={event => changeOrder(order, event.target.value as Order["status"])}><option value="new">New</option><option value="confirmed">Confirmed</option><option value="fulfilled">Fulfilled</option><option value="cancelled">Cancelled</option></select></td></tr>)}</tbody></table></div> : <div className="admin-empty"><Icon name="box" size={30} /><h3>Your next celebration is on its way.</h3><p>{hosted ? "Public enquiry submissions are disabled in this preview." : "Place a demo enquiry from any storefront to see it here."}</p><a className="button secondary" href={links.remix} target="_blank" rel="noreferrer">Explore the collection <Icon name="arrow" size={16} /></a></div>;

  return <div className="studio">
    <aside className="studio-sidebar"><a className="studio-brand" href={hosted ? links.studio : "/admin"}><span className="studio-logo">B<span>.</span></span><div>The Bridal Edit<small>CONTENT STUDIO</small></div></a><span className="sidebar-label">YOUR WORKSPACE</span><nav aria-label="Studio navigation">{navigation.map(item => <button key={item.id} className={section === item.id ? "selected" : ""} onClick={() => { setSection(item.id); setError(""); }}><Icon name={item.icon} size={19} />{item.label}{item.id === "orders" && <span className="sidebar-count">{orders.filter(order => order.status === "new").length}</span>}</button>)}</nav><div className="sidebar-bottom"><span className="connection-dot" /> Live inventory API<p>One collection.<br />Three beautiful possibilities.</p><a href={links.remix} target="_blank" rel="noreferrer">Visit storefront <Icon name="arrow" size={16} /></a><button onClick={logout}>Sign out</button></div></aside>
    <div className="studio-body"><header className="studio-topbar"><div><span className="connection-dot" />Demo workspace <span className="topbar-divider">/</span><span>{hosted ? "Changes persist in hosted SQLite" : "Changes persist locally"}</span></div><div>{(!hosted || purchasing) && <a href={hosted ? `${links.studio}smart-view/` : "/admin/smart-view"}>Smart View</a>}<span className="avatar">DE</span><span>Demo editor</span></div></header>
      <main className="studio-main"><div className="studio-page-heading"><div><span className="eyebrow">THE BRIDAL EDIT / STUDIO</span><h1>{section === "overview" ? "Good things are taking shape." : section === "products" ? "Your collection" : section === "orders" ? "Every new beginning" : section === "showrooms" ? "Your showroom network" : "The finishing touches"}</h1><p>{section === "overview" ? "A little overview of your collection and what comes next." : section === "products" ? "Consider every detail. Your changes appear across all three storefronts." : section === "orders" ? "Demo enquiries, thoughtfully kept in one place. No real payments." : section === "showrooms" ? "Real locations and clear availability help brides discover nearby samples." : "The shared details that make each experience feel like you."}</p></div>{(section === "overview" || section === "products") && <button className="button admin-primary" disabled={busy} onClick={() => { setEditor(newProduct()); setError(""); }}>+ Add a gown</button>}</div>
      {notice && <div className="studio-notice" role="status"><Icon name="check" size={18} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><Icon name="close" size={16} /></button></div>}
      {error && !editor && !showroomEditor && <p className="error studio-error" role="alert">{error}</p>}
      {section === "overview" && <>
        <div className="stat-grid">{[
          ["Gowns in the edit", products.length.toString(), `${published} published, ${products.length - published} drafts`, "bag"],
          ["Ready for a new beginning", products.filter(product => product.readyToShip && product.stock > 0).length.toString(), `${products.reduce((sum, product) => sum + product.stock, 0)} gowns in stock`, "sun"],
          ["Demo enquiries", orders.length.toString(), `${orders.filter(order => order.status === "new").length} awaiting a little attention`, "box"],
          ["Enquiry collection value", money(reserved), "Demo only. No payments collected.", "heart"]
        ].map(([label, value, note, icon]) => <section className="stat-card" key={label}><div><span>{label}</span><Icon name={icon} size={20} /></div><strong>{value}</strong><small>{note}</small></section>)}</div>
        <div className="studio-overview-grid"><section className="studio-panel"><div className="panel-heading"><div><h2>One collection. Three perspectives.</h2><p>Preview your shared catalog through each storefront.</p></div><span className="tag green">All connected</span></div><div className="preview-grid">{[
          ["Ivory & Form", "The considered retail experience", links.remix, "retail"],
          ["Petal & Thread", "A personal, inclusive atelier", links.nuxt, "atelier"],
          ["Aisle / Archive", "An editorial point of view", links.next, "editorial"]
        ].map(([name, description, href, theme], index) => <a className={`preview-card preview-${theme}`} key={href} href={href} target="_blank" rel="noreferrer"><img src={`${apiBase}/media/study-${index * 2}.svg`} alt="" /><span><strong>{name}</strong><small>{description}</small><b>Open preview &#8599;</b></span></a>)}</div></section><section className="studio-panel studio-note"><span className="eyebrow">A THOUGHTFUL PLACE TO START</span><h2>Small details.<br /><em>Beautiful possibilities.</em></h2><p>Update a gown, adjust availability, or change the collection announcement. Every storefront shares the same live catalog.</p><button className="text-button" onClick={() => setSection("settings")}>Make it your own <span aria-hidden="true">&rarr;</span></button><span className="studio-flower" aria-hidden="true">&#10043;</span></section></div>
        <section className="studio-panel"><div className="panel-heading"><div><h2>Nearby discovery readiness</h2><p>Only in-stock samples assigned to showrooms with a known location can appear nearby.</p></div><button className="text-button" onClick={() => setSection("showrooms")}>Manage showrooms &rarr;</button></div><dl className="discovery-stats"><div><dt>Showrooms</dt><dd>{showrooms.length}</dd></div><div><dt>Missing location</dt><dd>{showrooms.filter(showroom => !located(showroom)).length}</dd></div><div><dt>Unassigned gowns</dt><dd>{products.filter(product => !product.retailerId || !showrooms.some(showroom => showroom.retailerId === product.retailerId)).length}</dd></div><div><dt>Located, in-stock samples</dt><dd>{products.filter(product => product.sample === true && product.stock > 0 && product.showroom && located(product.showroom)).length}</dd></div></dl></section>
        <section className="studio-panel"><div className="panel-heading"><div><h2>Recent enquiries</h2><p>The latest little beginnings.</p></div><button className="text-button" onClick={() => setSection("orders")}>View all <span aria-hidden="true">&rarr;</span></button></div>{orderTable(orders.slice(0, 5))}</section>
      </>}
      {section === "products" && <section className="studio-panel"><div className="product-admin-toolbar"><div className="admin-tabs">{["all", "published", "draft"].map(value => <button key={value} className={visibility === value ? "current" : ""} onClick={() => setVisibility(value)}>{value === "all" ? "All gowns" : value === "published" ? "Published" : "Drafts"} <span>{value === "all" ? products.length : value === "published" ? published : products.length - published}</span></button>)}</div><label className="search-field"><Icon name="search" size={16} /><input type="search" aria-label="Search studio gowns" placeholder="Search gowns..." value={search} onChange={event => setSearch(event.target.value)} /></label></div><div className="table-scroll"><table className="studio-table product-table"><thead><tr><th>Gown</th><th>Status</th><th>Silhouette / fabric</th><th>Inventory</th><th>Price</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{shown.map(product => <tr key={product.id}><td><div className="admin-product-name"><img src={productImage(product)} alt="" /><div><button onClick={() => { setEditor({ ...product }); setError(""); }}>{product.name}</button><small>{product.readyToShip ? "Quick-ship collection" : "Made to order"}</small></div></div></td><td><span className={`tag ${product.published ? "green" : ""}`}>{product.published ? "Published" : "Draft"}</span></td><td>{product.silhouette}<small>{product.fabric}</small></td><td><span className={product.stock < 5 ? "stock-low" : ""}>{product.stock} in stock</span></td><td><strong>{money(product.price)}</strong></td><td><button className="text-button" onClick={() => { setEditor({ ...product }); setError(""); }} aria-label={`Edit ${product.name}`}>Edit &rarr;</button></td></tr>)}</tbody></table>{!shown.length && <div className="admin-empty"><h3>No gowns match this view.</h3><button className="text-button" onClick={() => { setVisibility("all"); setSearch(""); }}>Reset the view</button></div>}</div><div className="table-footer">{shown.length} gowns &middot; Changes persist in the connected catalog</div></section>}
      {section === "orders" && <section className="studio-panel"><div className="panel-heading"><div><h2>All demo enquiries</h2><p>Enquiries do not reserve stock. Cancelling one has no inventory effect.</p></div><span className="tag">{orders.length} total</span></div>{orderTable(orders)}</section>}
      {section === "showrooms" && <section className="studio-panel"><div className="panel-heading"><div><h2>Showroom dashboard</h2><p>Companies in this demo only. A company can exist without an address or location.</p></div><button className="button admin-primary" disabled={busy} onClick={() => openShowroom(newShowroom())}>+ Add showroom</button></div><div className="table-scroll"><table className="studio-table"><thead><tr><th>Showroom / retailer ID</th><th>Address</th><th>Nearby discovery</th><th>Assigned gowns</th><th>Actions</th></tr></thead><tbody>{showrooms.map(showroom => <tr key={showroom.id}><td><strong>{showroom.name}</strong><small>{showroom.retailerId}</small></td><td>{[showroom.address1, showroom.address2, showroom.city, showroom.state, showroom.zip, showroom.country].filter(Boolean).join(", ") || "Address not set"}</td><td>{located(showroom) ? "Location ready" : "Find address location"}<small>{showroom.locationId === undefined ? "No location yet" : `Location ${showroom.locationId}`}</small></td><td>{products.filter(product => product.retailerId === showroom.retailerId).length}</td><td><button className="text-button" disabled={busy} aria-label={`Edit showroom ${showroom.name}`} onClick={() => openShowroom(showroom)}>Edit &rarr;</button></td></tr>)}</tbody></table>{!showrooms.length && <div className="admin-empty"><h3>No showrooms yet.</h3><p>Add a showroom, then assign gowns in the gown editor.</p></div>}</div></section>}
      {section === "settings" && settings && <form className="studio-panel settings-form" onSubmit={saveSettings}><div className="panel-heading"><div><h2>Collection content</h2><p>Shared across the retail, atelier, and editorial experiences.</p></div></div><div className="settings-fields"><label className="field-label">Announcement bar<textarea value={settings.announcement} maxLength={180} required onChange={event => setSettings({ ...settings, announcement: event.target.value })} /><small>Appears at the top of every storefront.</small></label><label className="field-label">Collection heading<input value={settings.collectionTitle} maxLength={80} required onChange={event => setSettings({ ...settings, collectionTitle: event.target.value })} /></label><label className="field-label">Quick-ship lead time, in days<input type="number" min="1" max="90" value={settings.shippingDays} required onChange={event => setSettings({ ...settings, shippingDays: Number(event.target.value) })} /></label><button className="button admin-primary" disabled={busy}>{busy ? "Saving..." : "Save collection settings"}</button></div><div className="integration-note"><Icon name="box" size={22} /><div><strong>Headless-ready demo catalog</strong><p>The REST API follows a CMS-style namespace. Content persists in the connected SQLite store; stock is tracked by the connected inventory API. Its token stays on the server. No payments are accepted.</p></div></div></form>}
      <footer className="studio-footer">The Bridal Edit &middot; Original demo workspace<span>One catalog, many possibilities.</span></footer>
      </main>
    </div>
    <Modal open={!!editor} onClose={() => { if (!busy) { setEditor(null); setError(""); } }} className="editor-dialog">{editor && <form onSubmit={save} aria-busy={busy}>
      <div className="editor-header"><span className="eyebrow">COLLECTION EDITOR</span><h2>{editor.id ? `A closer look at ${editor.name}` : "A new beginning"}</h2><p>Changes are shared by all three storefronts.</p></div>
      <fieldset disabled={busy}><div className="editor-layout"><div className="editor-fields">
        <label className="field-label">Gown name<input required maxLength={80} value={editor.name} onChange={event => edit("name", event.target.value)} /></label>
        <label className="field-label">The story<textarea required minLength={10} maxLength={1500} value={editor.description} onChange={event => edit("description", event.target.value)} /></label>
        <div className="field-pair"><label className="field-label">Price, USD<input type="number" min="1" step="1" required value={editor.price / 100} onChange={event => edit("price", Math.round(Number(event.target.value) * 100))} /></label><label className="field-label">Compare-at price, USD<input type="number" min="1" step="1" value={editor.compareAt ? editor.compareAt / 100 : ""} onChange={event => edit("compareAt", event.target.value ? Math.round(Number(event.target.value) * 100) : null)} /></label></div>
        <div className="field-pair"><label className="field-label">Silhouette<select value={editor.silhouette} onChange={event => edit("silhouette", event.target.value as Product["silhouette"])}>{silhouettes.map(value => <option key={value}>{value}</option>)}</select></label><label className="field-label">Fabric<input list="gown-fabrics" required maxLength={120} value={editor.fabric} onChange={event => edit("fabric", event.target.value)} /><datalist id="gown-fabrics">{fabrics.map(value => <option key={value} value={value} />)}</datalist></label></div>
        <label className="field-label">Trim<input maxLength={300} value={editor.trim ?? ""} onChange={event => edit("trim", event.target.value)} /><small>Optional. Leave blank when no trim is specified.</small></label>
        <label className="field-label">Sizes, separated by commas<input required value={editor.sizes.join(", ")} onChange={event => edit("sizes", event.target.value.split(",").map(value => value.trim()))} /></label>
        <label className="field-label">Colors, separated by commas<input required value={editor.colors.join(", ")} onChange={event => edit("colors", event.target.value.split(",").map(value => value.trim()))} /></label>
        <label className="field-label">Retailer / showroom<select value={editor.retailerId ?? ""} onChange={event => edit("retailerId", event.target.value)}><option value="">Unknown / unassigned</option>{editor.retailerId && !showrooms.some(showroom => showroom.retailerId === editor.retailerId) && <option value={editor.retailerId}>Unknown retailer ({editor.retailerId})</option>}{showrooms.map(showroom => <option key={showroom.id} value={showroom.retailerId}>{showroom.name} — {showroom.retailerId}</option>)}</select><small>Nearby results also require sample inventory and a located showroom address.</small></label>
      </div><aside className="editor-sidebar"><img src={`${apiBase}/media/study-${editor.art}.svg`} alt="Selected illustration palette" /><label className="field-label">Illustration palette<select value={editor.art} onChange={event => edit("art", Number(event.target.value))}>{Array.from({ length: 8 }, (_, index) => <option value={index} key={index}>Studio study {index + 1}</option>)}</select></label><label className="field-label">Available inventory<input type="number" min="0" max="10000" required value={editor.stock} onChange={event => edit("stock", Number(event.target.value))} /></label>{[["published", "Published on storefronts"], ["readyToShip", "Quick-ship eligible"], ["featured", "Featured in the edit"], ["sample", "Try-on sample"]].map(([key, label]) => <label className="check-label" key={key}><input type="checkbox" checked={Boolean(editor[key as keyof Product])} onChange={event => edit(key as "published" | "readyToShip" | "featured" | "sample", event.target.checked)} />{label}</label>)}<p className="fine-print">Mark a try-on sample only when it is genuinely available to try at the assigned showroom.</p></aside></div></fieldset>
      {error && <p className="error" role="alert">{error}</p>}<div className="editor-footer">{editor.id && <button type="button" className="delete-button" onClick={() => remove(editor)} disabled={busy}>Delete gown</button>}<button type="button" className="button secondary" onClick={() => { setEditor(null); setError(""); }} disabled={busy}>Cancel</button><button className="button admin-primary" disabled={busy}>{busy ? "Saving..." : "Save gown"}</button></div>
    </form>}</Modal>
    <Modal open={!!showroomEditor} onClose={() => { if (!busy) { setShowroomEditor(null); setError(""); } }} className="editor-dialog">{showroomEditor && <form onSubmit={saveShowroom} aria-busy={busy}><div className="editor-header"><span className="eyebrow">SHOWROOM EDITOR</span><h2>{showroomEditor.id ? `Edit ${showroomEditor.name}` : "Add a showroom"}</h2><p>Enter an address or ZIP code below, then find its location with Google. A complete physical address is required to save a showroom. Changed addresses are located automatically on save.</p></div><fieldset disabled={busy}>
      <div className="field-pair"><label className="field-label">Showroom name<input required maxLength={100} value={showroomEditor.name} onChange={event => editShowroom("name", event.target.value)} /></label><label className="field-label">Retailer ID<input required maxLength={100} placeholder="bridal-demo:showroom-slug" readOnly={!!showroomEditor.id} value={showroomEditor.retailerId} onChange={event => editShowroom("retailerId", event.target.value)} /><small>{showroomEditor.id ? "Retailer ID cannot be changed." : "Choose a unique bridal-demo:showroom-slug identifier."}</small></label></div>
      <label className="field-label">Address line 1<input required maxLength={200} value={showroomEditor.address1} onChange={event => editShowroom("address1", event.target.value)} /></label>
      <label className="field-label">Address line 2<input maxLength={200} value={showroomEditor.address2} onChange={event => editShowroom("address2", event.target.value)} /></label>
      <div className="field-pair"><label className="field-label">City<input required maxLength={100} value={showroomEditor.city} onChange={event => editShowroom("city", event.target.value)} /></label><label className="field-label">State / province<input maxLength={100} value={showroomEditor.state} onChange={event => editShowroom("state", event.target.value)} /></label></div>
      <div className="field-pair"><label className="field-label">ZIP / postal code<input maxLength={30} value={showroomEditor.zip} onChange={event => editShowroom("zip", event.target.value)} /></label><label className="field-label">Country<input required maxLength={100} value={showroomEditor.country} onChange={event => editShowroom("country", event.target.value)} /></label></div>
      <button type="button" className="button secondary" onClick={findShowroomLocation} disabled={busy}>{busy ? "Finding location..." : "Find location with Google"}</button>
      <p className="fine-print">Address lookup by <span className="google-attribution" translate="no">Google Maps</span>. A ZIP-only match is an approximate area centre, not a confirmed retail address.</p>
      {showroomLocationLabel && <p role="status">Location found: {showroomLocationLabel}</p>}
      <label className="field-label">Time zone ID<input maxLength={100} placeholder="e.g. America/New_York" value={showroomEditor.timeZoneId} onChange={event => editShowroom("timeZoneId", event.target.value)} /></label>
    </fieldset>{error && <p className="error" role="alert">{error}</p>}<div className="editor-footer"><button type="button" className="button secondary" disabled={busy} onClick={() => { setShowroomEditor(null); setError(""); }}>Cancel</button><button className="button admin-primary" disabled={busy}>{busy ? "Saving..." : "Save showroom"}</button></div></form>}</Modal>
  </div>;
}
