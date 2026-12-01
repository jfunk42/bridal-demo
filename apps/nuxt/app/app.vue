<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { createError, useFetch, useRuntimeConfig } from "#imports";
import {
  API_PATH, api, defaultFilters, fabrics, filterProducts, findNearbyGowns, money, productImage, silhouettes, storefrontLinks,
  type CartItem, type Catalog, type LocationMatch, type Order, type Product
} from "@bridal-demo/core";

const config = useRuntimeConfig();
const apiBase = String(config.public.apiBase);
const publicDemo = config.public.publicDemo;
const links = storefrontLinks(publicDemo);
const catalogBase = import.meta.server ? String(config.apiServerBase) : apiBase;
const { data: catalog, error: loadError } = await useFetch<Catalog>(`${catalogBase}${API_PATH}/catalog`, { key: "catalog" });
if (loadError.value || !catalog.value) {
  throw createError({ statusCode: 503, statusMessage: "The catalog is unavailable. Start the workspace API and refresh." });
}
const filters = reactive({ ...defaultFilters });
const favorites = ref<string[]>([]);
const cart = ref<CartItem[]>([]);
const selected = ref<Product | null>(null);
const size = ref("8");
const color = ref("Ivory");
const error = ref("");
const notice = ref("");
const busy = ref(false);
const order = ref<Order | null>(null);
const mobileFilters = ref(false);
const hydrated = ref(false);
const info = ref("");
const detailDialog = ref<HTMLDialogElement | null>(null);
const bagDialog = ref<HTMLDialogElement | null>(null);
const infoDialog = ref<HTMLDialogElement | null>(null);
const origin = ref<LocationMatch | null>(null);
const address = ref("");
const radiusKm = ref(100);
const nearbyError = ref("");
const locating = ref(false);
let locationRequest = 0;
const filteredProducts = computed(() => filterProducts(catalog.value?.products ?? [], filters, favorites.value));
const nearbyProducts = computed(() => origin.value ? findNearbyGowns(filteredProducts.value, origin.value, radiusKm.value) : null);
const products = computed(() => nearbyProducts.value ?? filteredProducts.value);
const fabricOptions = computed(() => Array.from(new Set([...fabrics, ...(catalog.value?.products ?? []).map(product => product.fabric)])).sort());
const cartTotal = computed(() => cart.value.reduce((sum, item) => sum + (catalog.value?.products.find(product => product.id === item.productId)?.price ?? 0) * item.quantity, 0));
const cartCount = computed(() => cart.value.reduce((sum, item) => sum + item.quantity, 0));

onMounted(() => {
  hydrated.value = true;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem("bridal-favorites-atelier") ?? "[]");
    if (Array.isArray(saved) && saved.every(item => typeof item === "string")) favorites.value = saved;
    else notice.value = "Your saved list could not be read. You can start a new one.";
  } catch { notice.value = "Favorites will last for this visit; browser storage is unavailable."; }
});
onBeforeUnmount(() => { locationRequest += 1; });
function clearNearby() { locationRequest += 1; origin.value = null; locating.value = false; nearbyError.value = ""; }
function locate() {
  const request = ++locationRequest;
  nearbyError.value = ""; origin.value = null;
  if (!navigator.geolocation) { nearbyError.value = "Geolocation is unavailable. Enter an address or ZIP code below instead."; return; }
  locating.value = true;
  navigator.geolocation.getCurrentPosition(position => {
    if (request !== locationRequest) return;
    origin.value = { latitude: position.coords.latitude, longitude: position.coords.longitude, formattedAddress: "your current location" };
    locating.value = false; filters.readyOnly = false;
  }, reason => {
    if (request !== locationRequest) return;
    locating.value = false;
    nearbyError.value = reason.code === 1 ? "Location permission denied. Enter an address or ZIP code below instead." : "Your location could not be determined. Enter an address or ZIP code below instead.";
  }, { timeout: 10000, maximumAge: 60000 });
}
async function useAddress() {
  const request = ++locationRequest;
  locating.value = true; nearbyError.value = ""; origin.value = null;
  try {
    const location = await api<LocationMatch>("/geocode", { method: "POST", body: JSON.stringify({ address: address.value.trim() }) }, apiBase);
    if (request !== locationRequest) return;
    origin.value = location; filters.readyOnly = false;
  } catch (reason) {
    if (request === locationRequest) nearbyError.value = reason instanceof Error ? reason.message : "The address could not be found.";
  } finally { if (request === locationRequest) locating.value = false; }
}
function toggleNearby() {
  if (origin.value || locating.value) clearNearby();
  else if (address.value.trim()) void useAddress();
  else locate();
}
function distanceFor(id: string) { return nearbyProducts.value?.find(product => product.id === id)?.distanceKm; }
function showroomAddress(product: Product) {
  const showroom = product.showroom;
  return showroom ? [showroom.address1, showroom.address2, showroom.city, showroom.state, showroom.zip, showroom.country].filter(Boolean).join(", ") || "Address not available" : "";
}
watch(selected, async value => {
  await nextTick();
  if (value && !detailDialog.value?.open) detailDialog.value?.showModal();
  if (!value && detailDialog.value?.open) detailDialog.value.close();
});
function reset() { Object.assign(filters, defaultFilters); }
function shopSilhouette(value: Product["silhouette"]) { reset(); filters.silhouette = [value]; }
function favorite(id: string) {
  favorites.value = favorites.value.includes(id) ? favorites.value.filter(item => item !== id) : [...favorites.value, id];
  try { localStorage.setItem("bridal-favorites-atelier", JSON.stringify(favorites.value)); }
  catch { notice.value = "Your favorite is saved for this visit; browser storage is unavailable."; }
}
function view(product: Product) {
  selected.value = product;
  size.value = product.sizes.includes("8") ? "8" : product.sizes[0] ?? "";
  color.value = product.colors[0] ?? "";
  error.value = "";
}
function openBag() { error.value = ""; bagDialog.value?.showModal(); }
function openInfo(title: string) { info.value = title; infoDialog.value?.showModal(); }
function add() {
  const product = selected.value;
  if (!product) return;
  if (!product.sizes.includes(size.value) || !product.colors.includes(color.value)) {
    error.value = "A listed size and color are required. Contact the showroom if these details are missing."; return;
  }
  const quantity = cart.value.filter(item => item.productId === product.id).reduce((sum, item) => sum + item.quantity, 0);
  if (quantity >= Math.min(product.stock, 5)) { error.value = "You have reached the available quantity for this gown."; return; }
  const existing = cart.value.find(item => item.productId === product.id && item.size === size.value && item.color === color.value);
  if (existing) existing.quantity += 1;
  else cart.value.push({ productId: product.id, quantity: 1, size: size.value, color: color.value });
  detailDialog.value?.close(); selected.value = null; order.value = null; openBag();
}
async function submitEnquiry() {
  if (publicDemo) { error.value = "Enquiries are available only in the local demo."; return; }
  busy.value = true; error.value = "";
  try {
    order.value = await api<Order>("/orders", { method: "POST", body: JSON.stringify({ storefront: "nuxt", items: cart.value }) }, apiBase);
    cart.value = [];
    try { catalog.value = await api<Catalog>("/catalog", {}, apiBase); }
    catch { notice.value = "Your enquiry was saved, but stock could not refresh. Reload before sending another enquiry."; }
  } catch (reason) { error.value = reason instanceof Error ? reason.message : "The enquiry could not be completed."; }
  finally { busy.value = false; }
}
</script>

<template>
  <div v-if="catalog" class="storefront theme-atelier" :inert="!hydrated" :aria-busy="!hydrated">
    <a class="skip-link" href="#collection">Skip to collection</a>
    <div class="demo-strip"><span>THE BRIDAL EDIT <span class="demo-dot">/</span> A shared-catalog concept</span><div class="demo-links"><a :href="links.remix">Retail</a><a :href="links.nuxt" aria-current="page">Atelier</a><a :href="links.next">Editorial</a><a v-if="links.studio" :href="links.studio">Open studio &#8599;</a></div></div>
    <div class="atelier-utility"><span>Thoughtful gowns. Every kind of bride.</span><div><button @click="openInfo('Finding your fit')">Fit &amp; sizing</button><span>Sizes 0&ndash;28</span></div></div>
    <div class="announcement">{{ catalog.settings.announcement }}</div>
    <header class="shop-header">
      <a :href="links.nuxt" class="wordmark">petal &amp; thread<span>THE WEDDING COLLECTION</span></a>
      <label class="header-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></svg><input v-model="filters.search" type="search" aria-label="Search the collection" placeholder="Search wedding dresses"><a href="#collection" aria-label="Browse search results">&rarr;</a></label>
      <div class="header-actions"><button :class="['icon-button', { 'is-favorite': filters.favoritesOnly }]" aria-label="Show favorites" @click="filters.favoritesOnly = !filters.favoritesOnly"><span class="heart-icon" aria-hidden="true">&#9825;</span><span class="count">{{ favorites.length }}</span></button><button class="icon-button" aria-label="Open shopping bag" @click="openBag"><svg width="20" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/></svg><span class="count">{{ cartCount }}</span></button></div>
    </header>
    <nav class="atelier-nav" aria-label="Collections"><a href="#collection" class="active" @click="reset">Ready to ship</a><a href="#collection" @click="reset(); filters.readyOnly = false">Wedding dresses</a><a href="#silhouettes">Shop by silhouette</a><a href="#collection" @click="reset(); filters.maxPrice = 150000">Under $1,500</a><button @click="openInfo('Finding your fit')">Find your fit</button></nav>
    <main>
      <section class="hero">
        <div class="hero-copy"><span class="eyebrow">LESS WAITING. MORE BUTTERFLIES.</span><h1>Your dress.<br><em>Your kind of beautiful.</em></h1><p>A considered collection, without the long wait. Find your silhouette, your shade, your moment.</p><a class="button primary" href="#collection" @click="reset">Shop ready-to-ship <span aria-hidden="true">&rarr;</span></a><a class="hero-secondary" href="#silhouettes">Find your silhouette</a><div class="hero-footnote">Considered fabrics <span aria-hidden="true">&middot;</span> Your own kind of beautiful</div></div>
        <div class="hero-art"><div class="hero-image hero-image-back"><img :src="`${apiBase}/media/study-0.svg`" alt="Minimal satin wedding gown illustration"></div><div class="hero-image hero-image-front"><img :src="`${apiBase}/media/study-4.svg`" alt="Floral tulle wedding gown illustration"></div><span class="hero-art-caption">Made for<br>your moment.</span><span class="art-edition">THE READY-TO-WED EDIT</span></div>
      </section>
      <div class="benefit-bar"><span>&#10023; &nbsp; Ships in {{ catalog.settings.shippingDays }} days</span><span>&#9825; &nbsp; Inclusive sizes 0&ndash;28</span><span>&#10003; &nbsp; Live availability, thoughtfully simple</span></div>
      <section id="silhouettes" class="silhouette-shop" aria-labelledby="silhouette-heading">
        <div><h2 id="silhouette-heading">Find your silhouette</h2><p>A shape that feels like you. A good place to begin.</p></div>
        <div class="silhouette-grid"><a v-for="(value, index) in silhouettes" :key="value" href="#collection" :aria-label="`Shop ${value}`" @click="shopSilhouette(value)"><span class="silhouette-portrait"><img :src="`${apiBase}/media/study-${index}.svg`" :alt="`${value} silhouette illustration`" loading="lazy" width="600" height="800"></span><span>{{ value }} <span aria-hidden="true">&rarr;</span></span></a></div>
      </section>
      <section id="collection" class="collection">
        <div class="breadcrumbs">Home <span>/</span> Wedding dresses <span>/</span> Quick ship</div>
        <div class="collection-heading"><div><span class="eyebrow">THE WEDDING DRESS EDIT</span><h2>{{ catalog.settings.collectionTitle }}</h2><p>Explore the collection. Fall for the details. Make it yours.</p></div><a class="collection-guide" href="#silhouettes">Not sure where to start? <span>Explore silhouettes &rarr;</span></a></div>
        <div v-if="notice" class="notice" role="status">{{ notice }}<button aria-label="Dismiss notice" @click="notice = ''">&times;</button></div>
        <section class="nearby-panel" aria-labelledby="nearby-title">
          <div><span class="eyebrow">TRY IT ON, CLOSER TO HOME</span><h3 id="nearby-title">Find gown near me</h3><p>Discover in-stock samples at showrooms with a known location. Contact the showroom to confirm sample availability before visiting.</p></div>
          <div class="nearby-controls"><button class="button primary" :disabled="locating" @click="locate">{{ locating ? 'Finding your location...' : 'Use my location' }}</button><label class="field-label">Search radius<select v-model.number="radiusKm" aria-label="Search radius"><option v-for="value in [25, 50, 100, 250, 500]" :key="value" :value="value">{{ value }} km</option></select></label><button class="text-button" @click="clearNearby">Clear nearby</button></div>
          <form class="nearby-address-form" @submit.prevent="useAddress"><label class="field-label">Address or ZIP code<input v-model="address" type="text" required minlength="2" maxlength="500" placeholder="e.g. 84003 or a street address" @input="clearNearby"></label><button class="button secondary" :disabled="locating">{{ locating ? 'Finding location...' : 'Search nearby' }}</button></form>
          <p class="location-help">Address searches are sent to <span class="google-attribution" translate="no">Google Maps</span> only when you search. ZIP codes use an approximate area centre; your search is not saved.</p>
          <p v-if="nearbyError" class="error" role="alert">{{ nearbyError }}</p>
          <p v-if="origin" class="nearby-status" role="status">Nearest samples within {{ radiusKm }} km of {{ origin.formattedAddress }}. {{ products.length }} matching gowns. Nearest first; other collection filters still apply.</p>
        </section>
        <div class="catalog-toolbar"><div><button class="filter-toggle" :aria-expanded="mobileFilters" @click="mobileFilters = !mobileFilters">Filters &nbsp; &equiv;</button><span class="results-count">{{ products.length }} gowns to fall for</span></div><span v-if="origin" class="results-count">Nearest first</span><label v-else class="sort-label">Sort by <select v-model="filters.sort" aria-label="Sort gowns"><option value="featured">Featured</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="name">Name</option></select></label></div>
        <div class="catalog-layout">
          <aside :class="['filters', { 'filters-open': mobileFilters }]" aria-label="Filter gowns">
            <label class="search-field"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></svg><input v-model="filters.search" type="search" placeholder="Find your favorite..." aria-label="Search gowns"></label>
            <div><label class="check-label"><input type="checkbox" :checked="!!origin || locating" @change="toggleNearby">Near me</label>
            <label class="check-label quick-filter"><input v-model="filters.readyOnly" type="checkbox">Ready to ship only</label></div>
            <fieldset><legend>Your silhouette</legend><label v-for="value in silhouettes" :key="value" class="check-label"><input v-model="filters.silhouette" type="checkbox" :value="value">{{ value }}</label></fieldset>
            <fieldset><legend>Fabric &amp; feeling</legend><select v-model="filters.fabric" aria-label="Filter by fabric"><option value="">All fabrics</option><option v-for="value in fabricOptions" :key="value">{{ value }}</option></select></fieldset>
            <fieldset><legend>Your budget</legend><label class="range-label">Up to {{ money(filters.maxPrice) }}<input v-model.number="filters.maxPrice" aria-label="Maximum price" type="range" min="90000" max="300000" step="10000"></label></fieldset>
            <button class="text-button clear-filters" @click="reset">Clear all filters</button>
            <div class="stylist-note"><span class="eyebrow">A LITTLE ENCOURAGEMENT</span><p>Your perfect dress?<br>The one that feels like <em>you.</em></p><button class="text-button" @click="openInfo('Finding your fit')">Let&apos;s find your fit &rarr;</button></div>
          </aside>
          <div class="products-area">
            <div v-if="filters.silhouette.length || filters.fabric || filters.favoritesOnly" class="active-filters"><button v-for="value in filters.silhouette" :key="value" :aria-label="`Remove ${value} filter`" @click="filters.silhouette = filters.silhouette.filter(item => item !== value)">{{ value }} &times;</button><button v-if="filters.fabric" @click="filters.fabric = ''">{{ filters.fabric }} &times;</button><button v-if="filters.favoritesOnly" @click="filters.favoritesOnly = false">Saved gowns &times;</button></div>
            <div class="product-grid">
              <article v-for="(product, index) in products" :key="product.id" class="product-card">
                <div class="product-visual"><button class="product-image-button" :aria-label="`View ${product.name}`" @click="view(product)"><img :src="productImage(product, apiBase)" :alt="`${product.name}, an illustrated ${product.fabric.toLowerCase()} gown`" :loading="index > 3 ? 'lazy' : 'eager'" width="600" height="800"></button><span class="product-badge">{{ product.compareAt ? 'A lovely little saving' : product.featured ? 'The favorites edit' : product.readyToShip && product.stock > 0 ? 'Ready to ship' : product.sample ? 'Try-on sample' : 'The collection' }}</span><button :class="['favorite-button', { 'is-favorite': favorites.includes(product.id) }]" :aria-label="`${favorites.includes(product.id) ? 'Unsave' : 'Save'} ${product.name}`" :aria-pressed="favorites.includes(product.id)" @click="favorite(product.id)"><span class="heart-icon" aria-hidden="true">&#9825;</span></button><button class="quick-view" @click="view(product)">Meet {{ product.name }} <span aria-hidden="true">&rarr;</span></button></div>
                <div class="product-meta"><div><button class="product-name" @click="view(product)">{{ product.name }}</button><p>{{ product.fabric }} &middot; {{ product.silhouette }}</p></div><div class="product-price">{{ money(product.price) }}<del v-if="product.compareAt">{{ money(product.compareAt) }}</del></div></div><div class="product-bottom"><span>{{ product.colors.join(' · ') || 'Colors not specified' }}</span></div>
                <p v-if="product.trim" class="gown-trim">Trim: {{ product.trim }}</p>
                <div v-if="product.showroom" class="showroom-summary"><strong>{{ product.showroom.name }}</strong><span>{{ showroomAddress(product) }}</span><b v-if="distanceFor(product.id) !== undefined">{{ distanceFor(product.id)?.toFixed(1) }} km away</b><small>Contact the showroom to confirm sample availability.</small></div>
              </article>
            </div>
            <div v-if="!products.length" class="empty-state"><h3>Your dress is out there.</h3><p>{{ origin ? 'No located, in-stock samples match these filters within your radius. Try a wider radius, change your filters, or clear nearby to browse all gowns.' : 'Try a different silhouette, fabric, or budget to see a little more of the collection.' }}</p><button class="button secondary" @click="reset">Reset filters</button><button v-if="origin" class="button secondary" @click="clearNearby">Clear nearby</button></div>
            <p class="collection-end">A collection of possibilities. One beautifully you.</p>
          </div>
        </div>
      </section>
      <section class="editorial-note"><span class="eyebrow">MORE ROOM FOR THE MOMENTS THAT MATTER</span><h2>A little less waiting.<br><em>A whole lot of feeling.</em></h2><p>The right dress should fit your story, not the other way around. Our quick-ship collection brings thoughtful details to a timeline that works for you.</p><button class="text-button" @click="openInfo('Your story, on your timeline')">Get to know the edit &rarr;</button></section>
    </main>
    <footer class="shop-footer"><div class="wordmark">petal &amp; thread<span>YOUR OWN KIND OF FOREVER</span></div><p>An original storefront concept. All gowns are illustrated.<br>{{ publicDemo ? 'Read-only storefront preview. Manage the collection in the studio.' : 'Demo enquiries only \u2014 no payment is collected.' }}</p><div><button @click="openInfo('Finding your fit')">Fit &amp; sizing</button><button @click="openInfo('Your story, on your timeline')">Shipping</button><a v-if="links.studio" :href="links.studio">Studio admin</a></div></footer>
    <dialog ref="detailDialog" class="product-dialog" @cancel="selected = null" @click="event => { if (event.target === detailDialog) selected = null; }">
      <button class="icon-button dialog-close" aria-label="Close dialog" @click="selected = null">&times;</button>
      <div v-if="selected" class="detail-location"><p><strong>Colors:</strong> {{ selected.colors.join(', ') || 'Not specified' }}<br><strong>Trim:</strong> {{ selected.trim || 'Not specified' }}</p><div v-if="selected.showroom" class="showroom-summary"><strong>{{ selected.showroom.name }}</strong><span>{{ showroomAddress(selected) }}</span><b v-if="distanceFor(selected.id) !== undefined">{{ distanceFor(selected.id)?.toFixed(1) }} km away</b><small>Contact the showroom to confirm sample availability before visiting.</small></div></div>
      <div v-if="selected" class="product-detail"><img :src="productImage(selected, apiBase)" :alt="`Original ${selected.name} gown illustration`"><div class="detail-copy"><span class="eyebrow">THE QUICK-SHIP COLLECTION</span><h2>{{ selected.name }}</h2><div class="detail-price">{{ money(selected.price) }} <del v-if="selected.compareAt">{{ money(selected.compareAt) }}</del></div><p>{{ selected.description }}</p><div class="detail-specs"><span>{{ selected.silhouette }}</span><span>{{ selected.fabric }}</span><span>{{ selected.stock }} available</span></div><label class="field-label">Your size<select v-model="size" aria-label="Choose size"><option v-for="value in selected.sizes" :key="value">{{ value }}</option></select></label><label class="field-label">Your shade<select v-model="color" aria-label="Choose color"><option v-for="value in selected.colors" :key="value">{{ value }}</option></select></label><p v-if="error" class="error" role="alert">{{ error }}</p><button class="button primary full-width" :disabled="!selected.stock" @click="add">Add to bag &rarr;</button><small>Complimentary shipping. Leaves the studio in {{ catalog.settings.shippingDays }} days. Demo enquiries only.</small></div></div>
    </dialog>
    <dialog ref="bagDialog" class="bag-dialog"><button class="icon-button dialog-close" aria-label="Close dialog" @click="bagDialog?.close()">&times;</button><div class="bag-content"><span class="eyebrow">YOUR NEXT CHAPTER</span><h2>{{ order ? 'A beautiful choice.' : 'Your bag' }}</h2><div v-if="order" class="enquiry-success" role="status"><span class="success-check" aria-hidden="true">&#10003;</span><h3>Demo enquiry received</h3><p>{{ order.id }}</p><p>Find it in the studio&apos;s Enquiries tab. No payment or personal information was collected, and no stock is held.</p><button class="button primary" @click="bagDialog?.close(); order = null">Keep discovering</button></div><template v-else><p v-if="!cart.length">Your story is still unfolding. Add a gown you love.</p><div v-for="(item, index) in cart" :key="`${item.productId}-${item.size}-${item.color}`" class="bag-item"><img :src="`${apiBase}/media/${item.productId}.svg`" alt=""><div><h3>{{ catalog.products.find(product => product.id === item.productId)?.name ?? 'Unavailable gown' }}</h3><p>Size {{ item.size }} &middot; {{ item.color }} &middot; Qty {{ item.quantity }}</p><strong>{{ money((catalog.products.find(product => product.id === item.productId)?.price ?? 0) * item.quantity) }}</strong><button class="text-button" :aria-label="`Remove ${catalog.products.find(product => product.id === item.productId)?.name ?? 'gown'}`" @click="cart.splice(index, 1)">Remove</button></div></div><template v-if="cart.length"><div class="bag-total"><span>Subtotal</span><strong>{{ money(cartTotal) }}</strong></div><p class="fine-print">{{ publicDemo ? 'Public preview only. Enquiry submissions are available in the local demo.' : 'A demo enquiry only. No payment, email, or stock hold.' }}</p><p v-if="error" class="error" role="alert">{{ error }}</p><button class="button primary full-width" :disabled="busy || publicDemo" @click="submitEnquiry">{{ busy ? 'Sending...' : 'Place demo enquiry' }} <span aria-hidden="true">&rarr;</span></button></template></template></div></dialog>
    <dialog ref="infoDialog" class="info-dialog"><button class="icon-button dialog-close" aria-label="Close dialog" @click="infoDialog?.close()">&times;</button><span class="eyebrow">FROM THE STUDIO</span><h2>{{ info }}</h2><p>Open any gown to explore its available sizes, colors, fabric, trim, silhouette, and availability.</p><p>Quick-ship styles leave the studio in about {{ catalog.settings.shippingDays }} days. This is a local demo with original illustrations; no payments or real appointments are accepted.</p><button class="button secondary" @click="infoDialog?.close()">Back to the collection</button></dialog>
  </div>
</template>
