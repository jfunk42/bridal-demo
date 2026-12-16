import Head from "next/head";
import type { GetServerSideProps } from "next";
import { useEffect, useRef, useState } from "react";
import { api as requestApi, eligibleLines, gownAttributes, gownAttributeValues, matchingOrders, purchaseGroups, purchasingEmployee, purchasingRoutes, storefrontLinks,
  type PurchaseGroup, type PurchaseTarget, type PurchasingAction, type PurchasingFilters,
  type SpecialOrder, type SpecialOrderLine } from "@bridal-demo/core";
import { AttributeFilter } from "../../../components/AttributeFilter";

const hosted = process.env.NEXT_PUBLIC_BRIDAL_PUBLIC === "1";
const studioPath = hosted ? storefrontLinks(true).studio : "/admin/";
const dashboardPath = `${studioPath}smart-view`;
const worklistPath = `${dashboardPath}/unissued-special-orders`;
const api = <T,>(path: string, options?: RequestInit) => requestApi<T>(path, options, hosted ? "/bridal/api" : undefined);
const dashboard = [
  { title: "Recent Activity", cards: ["New contacts", "New appointments", "New sales", "New special orders", "New layaways"] },
  { title: "Event Management", cards: ["Bridal parties missing orders", "Bridal parties ready for POs", "Suit parties missing orders", "Suit parties ready for POs"] },
  { title: "Special Orders", cards: ["Unissued Special Orders", "Unsubmitted purchase orders", "Unconfirmed purchase orders", "Arriving purchase orders"] }
];
const emptyFilters: PurchasingFilters = {
  after: "", before: "", orderedAfter: "", orderedBefore: "", department: "", vendor: "", eventContact: "", orderNumber: "", trx: "",
  contact: "", itemName: "", associate: "", fabric: [], color: [], trim: [], silhouette: []
};
const filterFields = [
  ["after", "Event Date After"], ["before", "Event Date Before"], ["department", "Department"], ["vendor", "Vendor"],
  ["eventContact", "Event Contact"], ["orderNumber", "Unissued Order Number"], ["trx", "TRX Number"], ["contact", "Contact"],
  ["itemName", "Item Name"], ["associate", "Associate / User Name"],
  ["orderedAfter", "Order Date After"], ["orderedBefore", "Order Date Before"]
] as const;
const actions: Record<PurchasingAction, string> = {
  order: "Create POs per order", item: "Create POs by item", associate: "Associate orders to existing POs"
};
type Review = { action: PurchasingAction; groups: PurchaseGroup[]; incomplete: number[]; targets?: PurchaseTarget[] };
type Row = { order: SpecialOrder; lines: SpecialOrderLine[] };
type LinkedLine = { id: number; purchaseOrderId: number; purchaseOrderItemId: number };
const errorText = (error: unknown) => error instanceof Error ? error.message : "The inventory request did not complete.";
const money = (value?: number | null) => value == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
const validDates = (filters: PurchasingFilters) => !(filters.after && filters.before && filters.after > filters.before) &&
  !(filters.orderedAfter && filters.orderedBefore && filters.orderedAfter > filters.orderedBefore);

export const getServerSideProps: GetServerSideProps<{ worklist: boolean }> = async ({ params }) => {
  const view = params?.view;
  if (view && (!Array.isArray(view) ||
      view.length !== 1 || view[0] !== "unissued-special-orders")) return { notFound: true };
  return { props: { worklist: Boolean(view) } };
};

async function fetchOrders() {
  const result = await api<{ result: SpecialOrder[]; total: number }>(purchasingRoutes.unissued);
  return result.result;
}

export default function SmartView({ worklist }: { worklist: boolean }) {
  const [orders, setOrders] = useState<SpecialOrder[]>();
  const [authorized, setAuthorized] = useState<boolean>();
  const [purchasingEnabled, setPurchasingEnabled] = useState(!hosted);
  const [sampleOrders, setSampleOrders] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [filters, setFilters] = useState(emptyFilters);
  const [view, setView] = useState<"orders" | "items">("orders");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [ascending, setAscending] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [feedback, setFeedback] = useState<string[]>([]);
  const [review, setReview] = useState<Review>();
  const [targets, setTargets] = useState<Record<number, number>>({});
  const dialog = useRef<HTMLDialogElement>(null);
  const header = useRef<HTMLInputElement>(null);
  const locked = useRef(false);

  const refresh = async () => {
    setLoadError("");
    setRefreshing(true);
    try {
      const result = await fetchOrders();
      setOrders(result);
      setSelected(new Set());
      setPage(0);
    } catch (error) {
      setLoadError(errorText(error));
      setOrders(undefined);
    } finally {
      setRefreshing(false);
    }
  };
  useEffect(() => {
    void api<{ authenticated: boolean; sampleOrders?: boolean; purchasing?: boolean }>("/session").then(async session => {
      setAuthorized(session.authenticated);
      if (!session.authenticated) return;
      if (hosted && session.purchasing !== true) {
        setLoadError("Hosted purchasing is disabled.");
        return;
      }
      setPurchasingEnabled(true);
      setSampleOrders(!hosted && session.sampleOrders === true);
      await refresh();
    }).catch(error => setLoadError(errorText(error)));
  }, []);
  useEffect(() => {
    if (review && !dialog.current?.open) dialog.current?.showModal();
    if (!review && dialog.current?.open) dialog.current.close();
  }, [review]);

  const source = orders ?? [];
  const matching = validDates(filters) ? matchingOrders(source, filters) : [];
  const orderDates = (a: SpecialOrder, b: SpecialOrder) =>
    ((a.orderDate ?? "").localeCompare(b.orderDate ?? "") || a.trxNumber - b.trxNumber) * (ascending ? 1 : -1);
  const rows: Row[] = [...matching].sort(orderDates).flatMap(order => view === "orders" ?
    [{ order, lines: order.lineItems }] : order.lineItems.map(line => ({ order, lines: [line] })));
  const matchingIds = rows.flatMap(row => row.lines.map(line => line.id));
  const total = view === "orders" ? source.length : source.flatMap(eligibleLines).length;
  const checkedCount = matchingIds.filter(id => selected.has(id)).length;
  const allChecked = checkedCount > 0 && checkedCount === matchingIds.length;
  const orderCount = matching.filter(order => order.lineItems.some(line => selected.has(line.id))).length;
  const select = (lines: number[], checked: boolean) => setSelected(previous => {
    const next = new Set(previous);
    for (const id of lines) if (checked) next.add(id); else next.delete(id);
    return next;
  });
  useEffect(() => { if (header.current) header.current.indeterminate = checkedCount > 0 && !allChecked; }, [checkedCount, allChecked]);

  function changeFilter<K extends keyof PurchasingFilters>(key: K, value: PurchasingFilters[K]) {
    const next = { ...filters, [key]: value };
    const visible = new Set(matchingOrders(source, next).flatMap(order => order.lineItems.map(line => line.id)));
    setFilters(next);
    setSelected(previous => new Set(validDates(next) ? [...previous].filter(id => visible.has(id)) : []));
    setPage(0);
  }

  async function begin(action: PurchasingAction) {
    if (locked.current || refreshing || !selected.size) return;
    locked.current = true;
    setBusy(true);
    setActionError("");
    setFeedback([]);
    setTargets({});
    try {
      const { groups, incomplete } = purchaseGroups(source, selected, action);
      const available = action === "associate" ? (await api<{ result: PurchaseTarget[] }>(purchasingRoutes.targets, {
        method: "POST", body: "{}"
      })).result : undefined;
      setReview({ action, groups, incomplete, targets: available });
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  async function confirm() {
    if (locked.current || !review || review.incomplete.length) return;
    locked.current = true;
    setBusy(true);
    const results: string[] = [];
    try {
      const current = await fetchOrders();
      const { groups, incomplete } = purchaseGroups(current, selected, review.action);
      if (incomplete.length || JSON.stringify(groups) !== JSON.stringify(review.groups)) {
        setActionError("The selection changed in inventory. Review the refreshed worklist before retrying.");
        setReview(undefined);
        await refresh();
        return;
      }
      for (const group of groups) {
        const order = current.find(value => value.id === group.orderId);
        const name = `TRX ${order?.trxNumber ?? group.orderId}, ${group.lineIds.length} line(s)`;
        const target = targets[group.vendorId];
        try {
          let links: LinkedLine[];
          if (review.action === "associate") {
            if (!target || !order?.contactId) throw new Error("Choose an eligible PO and verify the order contact.");
            links = [await api<LinkedLine>(purchasingRoutes.associate(target, order.contactId, purchasingEmployee), {
              method: "POST", body: JSON.stringify({ id: group.lineIds[0] })
            })];
          } else {
            links = await api<LinkedLine[]>(purchasingRoutes.create(purchasingEmployee), {
              method: "POST", body: JSON.stringify(group.lineIds.map(id => ({ id })))
            });
          }
          results.push(`${name}: ${links.length} linked to inventory PO (ID ${links[0].purchaseOrderId}).`);
        } catch (error) {
          try {
            const latest = await api<SpecialOrder>(purchasingRoutes.order(group.orderId));
            const fulfilled = latest.lineItems.filter(line => group.lineIds.includes(line.id) &&
              line.purchaseOrderItemId && line.purchaseOrderId && (review.action !== "associate" || target === line.purchaseOrderId));
            results.push(fulfilled.length === group.lineIds.length ?
              `${name}: inventory now shows all ${fulfilled.length} linked.` : `${name}: ${errorText(error)} ${fulfilled.length} confirmed linked.`);
          } catch (reconcileError) {
            results.push(`${name}: result not confirmed. ${errorText(error)} Recheck failed: ${errorText(reconcileError)}`);
          }
        }
      }
      setFeedback(results);
      setReview(undefined);
      await refresh();
    } catch (error) {
      setActionError(errorText(error));
      setReview(undefined);
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  const itemOptions = source.flatMap(eligibleLines);
  const departments = [...new Set(itemOptions.flatMap(line => line.inventoryItem.departmentName ? [line.inventoryItem.departmentName] : []))].sort();
  const vendors = new Map(itemOptions.map(line => [line.itemVendorId, line.vendorName || `Vendor ${line.itemVendorId}`]));
  const targetVendors = [...new Set(review?.groups.map(group => group.vendorId))];
  const heading = worklist ? "Unissued Special Orders" : "Smart View";

  return <>
    <Head><title>{`${heading} | The Bridal Edit Studio`}</title><meta name="robots" content="noindex" /><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
    <div className="purchasing-shell">
      <header className="purchasing-top"><strong>The Bridal Edit <small>STUDIO</small></strong>
        <nav aria-label="Mockup toolbar">{["Home", "Smart View", "Calendar", "Online Tools", "Registry", "End of Day"].map(label => <button disabled key={label}>{label}</button>)}</nav>
      </header>
      <aside className="purchasing-sidebar" aria-label="Mockup navigation">{["Contacts", "Activities", "Inventory", "Point of Sale", "Purchasing", "Marketplace", "Reports", "Settings"].map(label =>
        <button disabled key={label} className={worklist && label === "Point of Sale" ? "current" : ""}>{label}</button>)}</aside>
      <main className="purchasing-main">
        <div className="purchasing-heading"><div>{worklist && <a href={dashboardPath}>← Smart View</a>}<h1>{heading}</h1></div>
          {sampleOrders && <a href={`${dashboardPath}/test-orders`}>Add test special orders</a>}
          {authorized && purchasingEnabled && <button type="button" onClick={() => void refresh()} disabled={!worklist || busy || refreshing}>Refresh inventory</button>}</div>
        {authorized === false && <p>Sign in to the <a href={studioPath}>studio</a> to view special orders.</p>}
        {loadError && <p className="error" role="alert">{loadError}</p>}
        {authorized !== false && !orders && !loadError && <p role="status">Loading special orders…</p>}
        {authorized && !worklist && dashboard.map(section => <section key={section.title} className="purchasing-dashboard">
          <h2>{section.title}</h2><div className="purchasing-cards">{section.cards.map(card => card === "Unissued Special Orders" ?
            orders ? <a key={card} href={worklistPath} aria-label={`${orders.length} ${card}`}><strong>{orders.length}</strong>{card}</a> :
              <button key={card} disabled><strong>—</strong>{card}</button> :
            <button key={card} disabled><strong>—</strong>{card}<small>Unavailable in this demo</small></button>)}</div>
        </section>)}
        {worklist && orders && <>
          <section className="purchasing-filters" aria-label="Filter special orders">
            {filterFields.map(([key, label]) => <label key={key}><span>{label}{key === "department" ? " / Item Type" : ""}</span>
              {key === "department" || key === "vendor" ? <select value={filters[key]} disabled={busy} onChange={event => changeFilter(key, event.target.value)}>
                <option value="">All</option>{key === "department" ? departments.map(value => <option key={value}>{value}</option>) :
                  [...vendors].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select> :
                <input type={["after", "before", "orderedAfter", "orderedBefore"].includes(key) ? "date" : "search"} value={filters[key]} disabled={busy}
                  onChange={event => changeFilter(key, event.target.value)} />}
            </label>)}
            {gownAttributes.map(key => {
              const options = [...new Map(itemOptions.flatMap(line => gownAttributeValues(line, key))
                .concat(filters[key]).map(value => [value.toLowerCase(), value])).values()].sort((a, b) => a.localeCompare(b));
              return <AttributeFilter key={key} label={key[0].toUpperCase() + key.slice(1)} options={options}
                selected={filters[key]} disabled={busy} onChange={value => changeFilter(key, value)} />;
            })}
            <button type="button" disabled={busy} onClick={() => { setFilters(emptyFilters); setSelected(new Set()); setPage(0); }}>Reset filters</button>
          </section>
          {!validDates(filters) && <p className="error" role="alert">Choose an end date on or after the start date.</p>}
          {actionError && <p className="error" role="alert">{actionError}</p>}
          {feedback.length > 0 && <ul role="status" className="purchasing-feedback">{feedback.map((line, index) => <li key={index}>{line}</li>)}</ul>}
          <section className="purchasing-list" aria-label="Special order results">
            <div className="purchasing-toolbar">
              <select aria-label="Bulk actions" value="" disabled={!selected.size || busy || refreshing} onChange={event => {
                const value = event.target.value;
                if (value === "order" || value === "item" || value === "associate") void begin(value);
              }}><option value="">Bulk Actions</option>{Object.entries(actions).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
              <button disabled>Split Payment</button><button disabled>Add Payment Plan</button>
              <small>{orderCount > 1 ? "Payment actions are unavailable for multiple orders." : "Payment actions are not available in this demo."}</small>
              <label>View <select disabled={busy} value={view} onChange={event => {
                setView(event.target.value === "items" ? "items" : "orders"); setSelected(new Set()); setPage(0);
              }}><option value="orders">By order</option><option value="items">By order item</option></select></label>
              <label>Show <select disabled={busy} value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(0); }}>
                {[10, 25, 50].map(size => <option key={size}>{size}</option>)}</select> entries</label>
            </div>
            <div className="table-scroll"><table className="studio-table">
              <thead><tr><th><input ref={header} type="checkbox" aria-label="Select all matching rows" checked={allChecked}
                disabled={!rows.length || busy} onChange={event => select(matchingIds, event.target.checked)} /></th><th>TRX #</th>
                <th aria-sort={ascending ? "ascending" : "descending"}><button onClick={() => { setAscending(!ascending); setPage(0); }}>Order Date {ascending ? "↑" : "↓"}</button></th>
                <th>Contact</th><th>Event Date</th><th>Event Contact</th><th>Associate</th>
                {view === "items" ? <><th>Item</th><th>Vendor</th><th>Quantity</th></> : <><th>Total</th><th>Bal. Due</th><th>% Paid</th></>}
                <th>Actions</th>
              </tr></thead>
              <tbody>{rows.slice(page * pageSize, (page + 1) * pageSize).map(({ order, lines }) => {
                const line = lines[0];
                const ids = lines.map(value => value.id);
                const count = ids.filter(id => selected.has(id)).length;
                return <tr key={view === "items" ? line.id : order.id}><td><input type="checkbox" disabled={busy}
                  ref={input => { if (input) input.indeterminate = count > 0 && count < ids.length; }}
                  aria-label={view === "items" ? `Select ${line.inventoryItem.name} for TRX ${order.trxNumber}` : `Select TRX ${order.trxNumber}`}
                  checked={count === ids.length} onChange={event => select(ids, event.target.checked)} /></td>
                  <td>SO #{order.trxNumber}</td><td>{order.orderDate?.slice(0, 10) ?? "—"}</td><td>{order.contactName ?? "—"}</td>
                  <td>{order.eventDate?.slice(0, 10) ?? "—"}</td><td>{order.eventContactName ?? "—"}</td><td>{order.employeeName ?? "—"}</td>
                  {view === "items" ? <><td>{line.inventoryItem.name}<small>{[line.inventoryItem.fabric, line.itemColor, line.itemSize].filter(Boolean).join(" / ")}</small></td>
                    <td>{line.vendorName ?? "—"}</td><td>{line.quantity}</td></> : <><td>{money(order.totalAmount)}</td><td>{money(order.balanceDue)}</td><td>{order.percentPaid ?? "—"}</td></>}
                  <td><a className="purchasing-row-edit" href={`${worklistPath}/${order.id}`}
                    aria-label={view === "items" ? `Edit ${line.inventoryItem.name} order ${order.trxNumber}` : `Edit order ${order.trxNumber}`}>Edit</a></td>
                </tr>;
              })}</tbody>
            </table></div>
            {!rows.length && <p className="purchasing-empty">No unissued special orders match this view.</p>}
            <footer className="purchasing-toolbar"><span aria-live="polite">{rows.length} of {total} {view === "orders" ? "orders" : "items"} match · {total - rows.length} filtered out · {checkedCount} item(s) selected</span>
              <button disabled={page === 0 || busy} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {page + 1} of {Math.max(1, Math.ceil(rows.length / pageSize))}</span>
              <button disabled={(page + 1) * pageSize >= rows.length || busy} onClick={() => setPage(page + 1)}>Next</button></footer>
          </section>
        </>}
      </main>
      <dialog ref={dialog} aria-label="Review bulk purchase action" onCancel={event => {
        event.preventDefault(); if (!busy) setReview(undefined);
      }} className="purchasing-dialog">
        {review && (review.incomplete.length ? <>
          <h2>Incomplete order selection</h2><p role="alert">Select every eligible item for TRX {review.incomplete.join(", ")}. Clear filters to find missing items or choose Create POs by item instead. Nothing was written.</p>
          <button autoFocus onClick={() => setReview(undefined)}>Back to selection</button>
        </> : <>
          <h2>{actions[review.action]}</h2><p>Review {review.groups.length} {review.action === "associate" ? "line associations" : "purchase orders"} for {checkedCount} selected items. No vendor is contacted.</p>
          {review.action === "associate" ? targetVendors.map(vendor => {
            const eligible = review.targets?.filter(target => target.vendorId === vendor) ?? [];
            return <label key={vendor}>{vendors.get(vendor)} <select value={targets[vendor] ?? ""} disabled={busy}
              onChange={event => setTargets(previous => ({ ...previous, [vendor]: Number(event.target.value) }))}>
              <option value="">{eligible.length ? "Choose a purchase order" : "No eligible purchase orders"}</option>
              {eligible.map(target => <option key={target.id} value={target.id}>PO #{target.purchaseOrderNumber}</option>)}
            </select></label>;
          }) : <ul>{review.groups.map(group => <li key={group.lineIds[0]}>TRX {source.find(order => order.id === group.orderId)?.trxNumber} · {vendors.get(group.vendorId)} · {group.lineIds.length} line(s)</li>)}</ul>}
          <div className="purchasing-toolbar"><button autoFocus disabled={busy} onClick={() => setReview(undefined)}>Cancel</button>
            <button className="purchasing-primary" disabled={busy || (review.action === "associate" && targetVendors.some(vendor => !targets[vendor]))}
              onClick={() => void confirm()}>{busy ? "Writing to inventory…" : "Confirm"}</button></div>
        </>)}
      </dialog>
    </div>
  </>;
}
