import Head from "next/head";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, purchasingRoutes, sampleAssociates, sampleContacts, sampleGowns, storefrontLinks,
  type SampleSpecialOrder, type SpecialOrder } from "@bridal-demo/core";

const hosted = process.env.NEXT_PUBLIC_BRIDAL_PUBLIC === "1";
const studio = hosted ? storefrontLinks(true).studio : "/admin/";
const dashboard = `${studio}smart-view`;
const worklist = `${dashboard}/unissued-special-orders`;
const apiBase = hosted ? "/bridal/api" : undefined;
const sizes = ["2", "4", "6", "8", "10", "12", "14", "16", "18", "20"];
const sampleLine = { gown: 0, size: "10", quantity: 1 };
const dayFromToday = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

export default function TestOrders() {
  const [session, setSession] = useState<{ authenticated: boolean; sampleOrders?: boolean }>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<SpecialOrder>();
  const [busy, setBusy] = useState(false);
  const [orderDate, setOrderDate] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [contact, setContact] = useState<number>(0);
  const [associate, setAssociate] = useState<number>(0);
  const [paid, setPaid] = useState(50);
  const [items, setItems] = useState([{ ...sampleLine, key: 0 }]);
  const nextKey = useRef(1);
  const preset = useRef(0);
  const submitting = useRef(false);
  useEffect(() => {
    setOrderDate(dayFromToday(0));
    setEventDate(dayFromToday(90));
    void api<{ authenticated: boolean; sampleOrders?: boolean }>("/session", {}, apiBase)
      .then(setSession).catch(reason => setError(reason instanceof Error ? reason.message : "Unable to check the studio session."));
  }, []);

  function vary() {
    const index = ++preset.current;
    setOrderDate(dayFromToday(-7 * (1 + index % 8)));
    setEventDate(dayFromToday(30 + 30 * (index % 6)));
    setAssociate(index % sampleAssociates.length);
    setContact(index % sampleContacts.length);
    setPaid([0, 25, 50, 100][index % 4]);
    setItems([index % sampleGowns.length, (index + 1) % sampleGowns.length].map((gown, line) => ({
      gown, quantity: line + 1, size: sizes[(index + line) % sizes.length], key: nextKey.current++
    })));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setSaved(undefined);
    const input: SampleSpecialOrder = {
      orderDate, eventDate, contact: sampleContacts[contact], associate: sampleAssociates[associate],
      percentPaid: paid, items: items.map(({ gown, quantity, size }) => ({ gown, quantity, size }))
    };
    try {
      setSaved(await api<SpecialOrder>(purchasingRoutes.addSample, { method: "POST", body: JSON.stringify(input) }, apiBase));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to add the test order.");
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  return <>
    <Head><title>Test Special Orders | The Bridal Edit Studio</title><meta name="robots" content="noindex" /><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
    <div className="purchasing-shell purchasing-test-shell">
      <header className="purchasing-top"><strong>The Bridal Edit <small>STUDIO TEST TOOLS</small></strong></header>
      <main className="purchasing-main">
        <div className="purchasing-heading"><div><a href={dashboard}>← Smart View</a><h1>Add test special orders</h1></div><a href={worklist}>Open unissued worklist</a></div>
        {error && <p className="error" role="alert">{error}</p>}
        {!session && !error && <p role="status">Checking studio session…</p>}
        {session && !session.authenticated && <p>Sign in to the <a href={studio}>studio</a> to continue.</p>}
        {session?.authenticated && !session.sampleOrders && <p>The test order builder is disabled in this studio.</p>}
        {session?.authenticated && session.sampleOrders && <>
          <p>Use fictional orders to try filtering and purchasing. {hosted ? "Test orders persist in demo inventory and appear in Smart View." :
            "Everything resets when the test API restarts."}</p>
          {saved && <p role="status">Created SO #{saved.trxNumber} with {saved.lineItems.length} line(s). <a href={worklist}>View unissued orders</a></p>}
          <form onSubmit={submit} className="purchasing-list purchasing-test-form">
            <fieldset disabled={busy}>
              <div className="purchasing-filters">
                <label><span>Order date</span><input required type="date" value={orderDate} onChange={event => setOrderDate(event.target.value)} /></label>
                <label><span>Event date</span><input required type="date" min={orderDate} value={eventDate} onChange={event => setEventDate(event.target.value)} /></label>
                <label><span>Contact</span><select value={contact} onChange={event => setContact(Number(event.target.value))}>{sampleContacts.map((name, index) => <option key={name} value={index}>{name}</option>)}</select></label>
                <label><span>Associate</span><select value={associate} onChange={event => setAssociate(Number(event.target.value))}>{sampleAssociates.map((name, index) => <option key={name} value={index}>{name}</option>)}</select></label>
                <label><span>Paid (%)</span><input required type="number" min={0} max={100} value={Number.isNaN(paid) ? "" : paid} onChange={event => setPaid(event.target.valueAsNumber)} /></label>
                <button type="button" onClick={vary}>Fill a varied example</button>
              </div>
              <h2>Order items</h2>
              {items.map(({ key, ...item }, index) => {
                const update = (patch: Partial<typeof sampleLine>) => setItems(values => values.map(value => value.key === key ? { ...value, ...patch } : value));
                const gown = sampleGowns[item.gown];
                return <fieldset key={key} className="purchasing-test-line"><legend>Item {index + 1}</legend>
                  <label>Gown <select value={item.gown} onChange={event => update({ gown: Number(event.target.value) })}>
                    {sampleGowns.map((option, value) => <option key={option.name} value={value}>{option.name}</option>)}
                  </select></label>
                  <label>Size <select value={item.size} onChange={event => update({ size: event.target.value })}>{sizes.map(size => <option key={size}>{size}</option>)}</select></label>
                  <label>Quantity <input type="number" required min={1} max={10} value={Number.isNaN(item.quantity) ? "" : item.quantity}
                    onChange={event => update({ quantity: event.target.valueAsNumber })} /></label>
                  <button type="button" disabled={items.length === 1} onClick={() => setItems(values => values.filter(value => value.key !== key))}>Remove item {index + 1}</button>
                  <small>{[gown.fabric, gown.color, gown.trim, gown.silhouette].join(" · ")} · {gown.vendor === 1 ? "Sample Atelier" : "Sample Veil Studio"}</small>
                </fieldset>;
              })}
              <div className="purchasing-toolbar">
                <button type="button" disabled={items.length >= 12} onClick={() => setItems([...items, { ...sampleLine, key: nextKey.current++ }])}>Add another item</button>
                <button type="submit">{busy ? "Creating…" : "Create test order"}</button>
              </div>
            </fieldset>
          </form>
        </>}
      </main>
    </div>
  </>;
}
