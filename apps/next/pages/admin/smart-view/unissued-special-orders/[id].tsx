import Head from "next/head";
import type { GetServerSideProps } from "next";
import { useEffect, useState } from "react";
import { api, purchasingRoutes, storefrontLinks, type SpecialOrder } from "@bridal-demo/core";

const hosted = process.env.NEXT_PUBLIC_BRIDAL_PUBLIC === "1";
const studioPath = hosted ? storefrontLinks(true).studio : "/admin/";
const worklist = `${studioPath}smart-view/unissued-special-orders`;
const apiBase = hosted ? "/bridal/api" : undefined;
const missing = "—";
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const amount = (value?: number | null) => value == null ? missing : currency.format(value);

export const getServerSideProps: GetServerSideProps<{ id: number }> = async ({ params }) => {
  const raw = params?.id;
  const id = Number(raw);
  if (typeof raw !== "string" ||
      !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(id)) return { notFound: true };
  return { props: { id } };
};

export default function OrderPreview({ id }: { id: number }) {
  const [order, setOrder] = useState<SpecialOrder>();
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void api<{ authenticated: boolean; purchasing?: boolean }>("/session", options, apiBase).then(async session => {
      if (controller.signal.aborted) return;
      if (!session.authenticated) { setSignedOut(true); return; }
      if (hosted && session.purchasing !== true) { setError("Hosted purchasing is disabled."); return; }
      const result = await api<SpecialOrder>(purchasingRoutes.order(id), options, apiBase);
      if (!controller.signal.aborted) setOrder(result);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load the order.");
    });
    return () => controller.abort();
  }, [id]);

  const details = order ? [
    ["Order number", order.originalTrxNumber ?? order.trxNumber], ["TRX number", order.trxNumber],
    ["Order date", order.orderDate?.slice(0, 10)], ["Event date", order.eventDate?.slice(0, 10)],
    ["Contact", order.contactName], ["Event contact", order.eventContactName], ["Associate", order.employeeName],
    ["Total", amount(order.totalAmount)], ["Balance due", amount(order.balanceDue)],
    ["Paid", order.percentPaid == null ? missing : `${order.percentPaid}%`]
  ] : [];

  return <>
    <Head><title>Special Order Preview | The Bridal Edit Studio</title><meta name="robots" content="noindex" /><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
    <div className="purchasing-shell purchasing-test-shell">
      <header className="purchasing-top"><strong>The Bridal Edit <small>STUDIO</small></strong></header>
      <main className="purchasing-main">
        <div className="purchasing-heading"><div><a href={worklist}>← Unissued Special Orders</a>
          <h1>{order ? `Special order SO #${order.trxNumber}` : "Special order preview"}</h1></div></div>
        {signedOut && <p>Sign in to the <a href={studioPath}>studio</a> to view this order.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {!order && !signedOut && !error && <p role="status">Loading order…</p>}
        {order && <>
          <p>This is a read-only preview. Editing, payments, and purchasing actions are disabled.</p>
          <section className="purchasing-list" aria-label="Order summary">
            <div className="purchasing-toolbar">
              {["Save changes", "Cancel order", "Split Payment", "Add Payment Plan", "Create PO"].map(action =>
                <button key={action} type="button" disabled>{action}</button>)}
            </div>
            <dl className="purchasing-order-summary">{details.map(([label, value]) => <div key={label}>
              <dt>{label}</dt><dd>{value ?? missing}</dd>
            </div>)}</dl>
          </section>
          <h2>Order items</h2>
          <section className="purchasing-list" aria-label="Order items">
            <div className="table-scroll"><table className="studio-table">
              <thead><tr><th>Item</th><th>Vendor</th><th>Size</th><th>Color</th><th>Fabric</th><th>Trim</th><th>Silhouette</th><th>Quantity</th><th>PO status</th><th>Actions</th></tr></thead>
              <tbody>{order.lineItems.map(line => <tr key={line.id}>
                <td>{line.inventoryItem.name}</td><td>{line.vendorName || missing}</td><td>{line.itemSize || missing}</td>
                <td>{line.itemColor || line.inventoryItem.color || missing}</td><td>{line.inventoryItem.fabric || missing}</td>
                <td>{line.inventoryItem.trim || missing}</td><td>{line.inventoryItem.silhouette || missing}</td><td>{line.quantity}</td>
                <td>{line.purchaseOrderId || line.purchaseOrderItemId ? "Linked" : "Unissued"}</td>
                <td><button type="button" disabled>Edit item</button></td>
              </tr>)}</tbody>
            </table></div>
            {!order.lineItems.length && <p className="purchasing-empty">No items on this order.</p>}
          </section>
        </>}
      </main>
    </div>
  </>;
}
