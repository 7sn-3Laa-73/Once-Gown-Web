/**
 * Once Gown Store - catalogue of approved gowns, cart, and cash-on-delivery checkout.
 * Reads `dresses` where status == 'approved', writes to `orders`.
 */
document.addEventListener('DOMContentLoaded', () => {
  const CART_KEY = 'once_gown_cart';
  const GOVERNORATES = [
    ['القاهرة', 'Cairo'], ['الجيزة', 'Giza'], ['الإسكندرية', 'Alexandria'], ['الدقهلية', 'Dakahlia'],
    ['الشرقية', 'Sharqia'], ['القليوبية', 'Qalyubia'], ['الغربية', 'Gharbia'], ['المنوفية', 'Monufia'],
    ['البحيرة', 'Beheira'], ['كفر الشيخ', 'Kafr El Sheikh'], ['الإسماعيلية', 'Ismailia'], ['بورسعيد', 'Port Said'],
    ['السويس', 'Suez'], ['الفيوم', 'Fayoum'], ['بني سويف', 'Beni Suef'], ['المنيا', 'Minya'],
    ['أسيوط', 'Asyut'], ['سوهاج', 'Sohag'], ['قنا', 'Qena'], ['الأقصر', 'Luxor'], ['أسوان', 'Aswan'],
    ['دمياط', 'Damietta'], ['شمال سيناء', 'North Sinai'], ['جنوب سيناء', 'South Sinai'],
    ['البحر الأحمر', 'Red Sea'], ['مطروح', 'Matrouh'], ['الوادي الجديد', 'New Valley']
  ];

  const FIRST_SIZE = 3;
  const PAGE_SIZE = 10;
  let pager = null;
  let hasMore = false;
  let loadingMore = false;
  let shownCart = '';
  const cartDresses = {}; // gowns in the cart that are not on a loaded page: id -> gown, or null if gone
  let dresses = [];
  let loaded = false;
  let cart = loadCart();

  const $ = id => document.getElementById(id);
  const elGrid = $('storeGrid');
  const elSearch = $('storeSearch');
  const elMode = $('storeMode');
  const elSize = $('storeSize');
  const elColor = $('storeColor');
  const elProductOverlay = $('productOverlay');
  const elProductContent = $('productContent');
  const elCartOverlay = $('cartOverlay');
  const elCartContent = $('cartContent');
  const elCartCount = $('cartCount');

  const t = k => i18n.t(k);
  const isAr = () => i18n.lang === 'ar';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => `${Number(n || 0).toLocaleString()} ${t('store.egp')}`;

  // ---------- helpers ----------
  function loadCart() {
    try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch (e) { return []; }
  }
  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { /* ignore */ }
    elCartCount.textContent = cart.length;
  }
  function canRent(d) { return (d.listingType || '').includes('إيجار') && Number(d.rentPrice) > 0; }
  function availability(d) { return d.availability || 'available'; }
  function isAvailable(d) { return availability(d) === 'available'; }
  function canBuy(d) { return (d.listingType || '').includes('بيع') && Number(d.sellPrice) > 0; }
  function dressTitle(d) {
    return `${d.brand || t('store.luxuryGown')}${d.color ? ' • ' + d.color : ''}`;
  }
  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'store-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  // ---------- catalogue ----------
  function startListener() {
    if (typeof db === 'undefined' || !db) {
      elGrid.innerHTML = `<div class="store-state">⚠️ Database connection unavailable.</div>`;
      return;
    }
    pager = createGownPager({
      status: 'approved',
      firstSize: FIRST_SIZE,
      pageSize: PAGE_SIZE,
      onChange: (list, state) => {
        dresses = list;
        hasMore = state.hasMore;
        loadingMore = state.loading;
        loaded = true;
        fillFilterOptions();
        renderGrid();
        refreshOpenCart();
      },
      onError: err => {
        console.error('Store listener error:', err);
        elGrid.innerHTML = `<div class="store-state">⚠️ ${esc(err.message)}</div>`;
      }
    });
  }

  function fillFilterOptions() {
    const keep = (el, firstKey, values) => {
      const cur = el.value;
      el.innerHTML = `<option value="">${esc(t(firstKey))}</option>` +
        values.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
      el.value = values.includes(cur) ? cur : '';
    };
    const uniq = key => [...new Set(dresses.map(d => d[key]).filter(Boolean))].sort();
    keep(elSize, 'store.allSizes', uniq('size'));
    keep(elColor, 'store.allColors', uniq('color'));
  }

  function filtered() {
    const q = elSearch.value.trim().toLowerCase();
    const mode = elMode.value;
    return dresses.filter(d => {
      if (mode === 'rent' && !canRent(d)) return false;
      if (mode === 'buy' && !canBuy(d)) return false;
      if (!canRent(d) && !canBuy(d)) return false;
      if (availability(d) === 'sold') return false;
      if (elSize.value && d.size !== elSize.value) return false;
      if (elColor.value && d.color !== elColor.value) return false;
      if (q) {
        const hay = [d.brand, d.color, d.dressCategory, d.fabric, d.size, d.governorate, d.city].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderGrid() {
    if (!loaded) return;
    const list = filtered();
    const footer = hasMore
      ? `<div class="store-more"><button type="button" class="store-btn store-btn-ghost" id="btnShowMore">${esc(t('store.showMore'))}</button></div>`
      : (loadingMore ? `<div class="store-state">${esc(t('store.loading'))}</div>` : '');
    if (!list.length) {
      elGrid.innerHTML = (loadingMore ? '' : `<div class="store-state">${esc(t('store.empty'))}</div>`) + footer;
      bindShowMore();
      return;
    }
    elGrid.innerHTML = list.map(d => {
      return `
        <article class="store-card ${isAvailable(d) ? '' : 'is-unavailable'}" data-id="${esc(d.id)}">
          ${isAvailable(d) ? '' : `<span class="store-badge">${esc(t('store.' + availability(d)))}</span>`}
          <img class="store-card-img" alt="" />
          <div class="store-card-body">
            <div class="store-card-title">${esc(dressTitle(d))}</div>
            <div class="store-card-meta">${esc([d.dressCategory, d.size].filter(Boolean).join(' • '))}</div>
            <div class="store-card-price">
              ${canRent(d) ? `<span>${esc(t('store.rentFrom'))}: ${money(d.rentPrice)}</span>` : ''}
              ${canBuy(d) ? `<span>${esc(t('store.buyFor'))}: ${money(d.sellPrice)}</span>` : ''}
            </div>
          </div>
        </article>`;
    }).join('') + footer;
    elGrid.querySelectorAll('.store-card').forEach((card, i) => showGownPhoto(card.querySelector('.store-card-img'), list[i], 'thumb'));
    bindShowMore();
  }

  function bindShowMore() {
    const btn = $('btnShowMore');
    if (btn) btn.addEventListener('click', () => pager.more());
  }

  [elSearch, elMode, elSize, elColor].forEach(el => el.addEventListener('input', renderGrid));
  elGrid.addEventListener('click', e => {
    const card = e.target.closest('.store-card');
    if (card) openProduct(card.dataset.id);
  });

  // ---------- product modal ----------
  function openProduct(id) {
    const d = dresses.find(x => x.id === id);
    if (!d) return;
    const total = gownPhotoTotal(d);
    const options = [];
    if (canRent(d)) options.push({ mode: 'rent', label: t('store.optRent'), price: d.rentPrice, extra: d.rentDuration ? `${t('store.for')} ${d.rentDuration}` : '' });
    if (canBuy(d)) options.push({ mode: 'buy', label: t('store.optBuy'), price: d.sellPrice, extra: '' });

    const spec = (k, v) => v ? `<div><span>${esc(t(k))}:</span> ${esc(v)}</div>` : '';
    const inCart = m => cart.some(c => c.dressId === d.id && c.mode === m);

    elProductContent.innerHTML = `
      ${total ? `
        <div class="store-slider">
          <img id="sliderImg" alt="" />
          ${total > 1 ? `<button type="button" class="slider-nav slider-prev" aria-label="Previous">‹</button>
          <button type="button" class="slider-nav slider-next" aria-label="Next">›</button>` : ''}
          ${total > 1 ? `<div class="slider-count" id="sliderCount">1 / ${total}</div>` : ''}
        </div>` : ''}
      <h2 class="store-h2 brand-title">${esc(dressTitle(d))}</h2>
      <div class="store-specs">
        ${spec('store.category', d.dressCategory)}
        ${spec('store.size', d.size)}
        ${spec('store.color', d.color)}
        ${spec('store.fabric', d.fabric)}
        ${spec('store.condition', d.condition)}
        ${spec('store.location', [d.governorate, d.city].filter(Boolean).join(' • '))}
        ${(d.accessories && d.accessories.length) ? spec('store.accessories', d.accessories.join('، ')) : ''}
        ${d.hasDefects && d.defectDetails ? `<div style="grid-column:1/-1"><span>⚠️</span> ${esc(d.defectDetails)}</div>` : ''}
        ${d.notes ? `<div style="grid-column:1/-1"><span>${esc(t('store.notes'))}:</span> ${esc(d.notes)}</div>` : ''}
      </div>
      <div class="store-options" id="productOptions">
        ${options.map((o, i) => `
          <label class="store-option ${i === 0 ? 'selected' : ''}">
            <span><input type="radio" name="buyMode" value="${o.mode}" ${i === 0 ? 'checked' : ''} />${esc(o.label)} ${o.extra ? `<small>(${esc(o.extra)})</small>` : ''}</span>
            <strong>${money(o.price)}</strong>
          </label>`).join('')}
      </div>
      ${Number(d.deposit) > 0 && canRent(d) ? `<div class="store-card-meta" style="margin-bottom:12px;">${esc(t('store.deposit'))} (${esc(t('store.optRent'))}): ${money(d.deposit)}</div>` : ''}
      <button type="button" class="store-btn" id="btnAddToCart">${esc(t('store.addToCart'))}</button>
    `;

    // Slider: each photo is fetched the first time someone flips to it
    let current = 0;
    const elSliderImg = $('sliderImg');
    const elSliderCount = $('sliderCount');
    const showSlide = () => {
      if (elSliderImg) showGownPhoto(elSliderImg, d, current);
      if (elSliderCount) elSliderCount.textContent = `${current + 1} / ${total}`;
    };
    const stepSlide = delta => {
      current = (current + delta + total) % total;
      showSlide();
    };
    showSlide();
    const prevBtn = elProductContent.querySelector('.slider-prev');
    const nextBtn = elProductContent.querySelector('.slider-next');
    if (prevBtn) prevBtn.addEventListener('click', () => stepSlide(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => stepSlide(1));

    const btn = $('btnAddToCart');
    const refreshBtn = () => {
      const m = elProductContent.querySelector('input[name="buyMode"]:checked').value;
      if (!isAvailable(d)) {
        btn.disabled = true;
        btn.textContent = `${t('store.notAvailable')} (${t('store.' + availability(d))})`;
        return;
      }
      btn.disabled = inCart(m);
      btn.textContent = inCart(m) ? t('store.inCart') : t('store.addToCart');
    };
    elProductContent.querySelectorAll('input[name="buyMode"]').forEach(r => r.addEventListener('change', () => {
      elProductContent.querySelectorAll('.store-option').forEach(o => o.classList.toggle('selected', o.contains(r) && r.checked));
      refreshBtn();
    }));
    refreshBtn();
    btn.addEventListener('click', () => {
      const m = elProductContent.querySelector('input[name="buyMode"]:checked').value;
      if (inCart(m)) return;
      cart.push({ dressId: d.id, mode: m });
      saveCart();
      toast(t('store.added'));
      elProductOverlay.classList.remove('active');
    });
    elProductOverlay.classList.add('active');
  }

  // ---------- cart ----------
  function findDress(id) {
    return dresses.find(x => x.id === id) || cartDresses[id] || null;
  }

  // The catalogue is paged, so a gown in the cart may not be loaded yet
  async function loadCartDresses() {
    const missing = [...new Set(cart.map(c => c.dressId))].filter(id => !dresses.some(d => d.id === id));
    await Promise.all(missing.map(async id => {
      const doc = await db.collection('dresses').doc(id).get();
      cartDresses[id] = (doc.exists && doc.data().status === 'approved') ? { ...doc.data(), id } : null;
    }));
  }

  async function openCart() {
    elCartOverlay.classList.add('active');
    if (cart.length && typeof db !== 'undefined' && db) {
      elCartContent.innerHTML = `<div class="store-state">${esc(t('store.loading'))}</div>`;
      try {
        await loadCartDresses();
      } catch (err) {
        console.error('Cart load error:', err);
        elCartContent.innerHTML = `<div class="store-state">⚠️ ${esc(err.message)}</div>`;
        return;
      }
    }
    renderCart();
  }

  function cartLines() {
    return cart.map(c => {
      const d = findDress(c.dressId);
      if (!d || !isAvailable(d) || !(c.mode === 'rent' ? canRent(d) : canBuy(d))) return { c, d: null };
      const price = c.mode === 'rent' ? Number(d.rentPrice) : Number(d.sellPrice);
      const deposit = c.mode === 'rent' ? Number(d.deposit) || 0 : 0;
      return { c, d, price, deposit };
    });
  }

  function cartSignature() {
    return JSON.stringify(cartLines().map(l => [l.c, Boolean(l.d), l.price, l.deposit]));
  }

  // Live catalogue changes redraw an open cart only if they affect it, keeping what was typed
  function refreshOpenCart() {
    if (!elCartOverlay.classList.contains('active') || !$('checkoutForm') || cartSignature() === shownCart) return;
    const typed = [...elCartContent.querySelectorAll('.checkout-form .store-input')].map(el => [el.id, el.value]);
    renderCart();
    typed.forEach(([id, value]) => { if ($(id)) $(id).value = value; });
  }

  function renderCart() {
    const lines = cartLines();
    shownCart = cartSignature();
    if (!lines.length) {
      elCartContent.innerHTML = `
        <h2 class="store-h2 brand-title">${esc(t('store.cartTitle'))}</h2>
        <div class="store-state">${esc(t('store.cartEmpty'))}</div>
        <button type="button" class="store-btn store-btn-ghost" id="btnCartContinue">${esc(t('store.continue'))}</button>`;
      $('btnCartContinue').addEventListener('click', () => elCartOverlay.classList.remove('active'));
      return;
    }
    const valid = lines.filter(l => l.d);
    const hasInvalid = valid.length !== lines.length;
    const subtotal = valid.reduce((s, l) => s + l.price, 0);
    const depositTotal = valid.reduce((s, l) => s + l.deposit, 0);

    elCartContent.innerHTML = `
      <h2 class="store-h2 brand-title">${esc(t('store.cartTitle'))}</h2>
      ${lines.map((l, i) => `
        <div class="cart-line">
          <img class="cart-line-img" src="assets/logo.jpg" alt="" />
          <div class="cart-line-info">
            <strong>${l.d ? esc(dressTitle(l.d)) : esc(t('store.unavailable'))}</strong><br />
            ${esc(l.c.mode === 'rent' ? t('store.optRent') : t('store.optBuy'))}${l.d ? ' • ' + money(l.price) : ''}
            ${l.deposit ? `<br /><small>${esc(t('store.deposit'))}: ${money(l.deposit)}</small>` : ''}
          </div>
          <button type="button" class="cart-line-remove" data-i="${i}">${esc(t('store.remove'))}</button>
        </div>`).join('')}
      <div class="cart-totals">
        <div><span>${esc(t('store.subtotal'))}</span><span>${money(subtotal)}</span></div>
        ${depositTotal ? `<div><span>${esc(t('store.depositTotal'))}</span><span>${money(depositTotal)}</span></div>` : ''}
        <div class="grand"><span>${esc(t('store.grandTotal'))}</span><span>${money(subtotal + depositTotal)}</span></div>
      </div>
      <div class="cart-cod">💵 ${esc(t('store.cod'))}</div>

      <h3 class="store-h2" style="margin-inline:0;font-size:1.05rem;">${esc(t('store.checkoutTitle'))}</h3>
      <form class="checkout-form" id="checkoutForm" novalidate>
        <input class="store-input" id="coName" placeholder="${esc(t('store.fullName'))}" autocomplete="name" />
        <input class="store-input" id="coPhone" placeholder="${esc(t('store.phone'))}" inputmode="tel" autocomplete="tel" />
        <div class="row">
          <select class="store-input" id="coGov">
            <option value="">${esc(t('store.governorate'))}</option>
            ${GOVERNORATES.map(g => `<option value="${esc(g[0])}">${esc(isAr() ? g[0] : g[1])}</option>`).join('')}
          </select>
          <input class="store-input" id="coCity" placeholder="${esc(t('store.city'))}" />
        </div>
        <input class="store-input" id="coAddress" placeholder="${esc(t('store.address'))}" autocomplete="street-address" />
        <input class="store-input" id="coNotes" placeholder="${esc(t('store.orderNotes'))}" />
        <div class="checkout-error" id="coError">${hasInvalid ? esc(t('store.unavailable')) : ''}</div>
        <button type="submit" class="store-btn" id="btnPlaceOrder" ${hasInvalid ? 'disabled' : ''}>${esc(t('store.placeOrder'))}</button>
      </form>`;

    elCartContent.querySelectorAll('.cart-line-img').forEach((img, i) => { if (lines[i].d) showGownPhoto(img, lines[i].d, 'thumb'); });
    elCartContent.querySelectorAll('.cart-line-remove').forEach(b => b.addEventListener('click', () => {
      cart.splice(Number(b.dataset.i), 1);
      saveCart();
      renderCart();
    }));
    $('checkoutForm').addEventListener('submit', e => { e.preventDefault(); placeOrder(valid, subtotal, depositTotal); });
  }

  async function placeOrder(valid, subtotal, depositTotal) {
    const f = {
      name: $('coName').value.trim(),
      phone: $('coPhone').value.trim(),
      governorate: $('coGov').value,
      city: $('coCity').value.trim(),
      address: $('coAddress').value.trim(),
      notes: $('coNotes').value.trim()
    };
    const err = $('coError');
    err.textContent = '';
    if (!f.name) { err.textContent = t('store.errName'); return; }
    if (!/^01[0-9]{9}$/.test(f.phone)) { err.textContent = t('store.errPhone'); return; }
    if (!f.governorate) { err.textContent = t('store.errGov'); return; }
    if (!f.address) { err.textContent = t('store.errAddress'); return; }
    if (typeof db === 'undefined' || !db) { err.textContent = t('store.errFail'); return; }

    const btn = $('btnPlaceOrder');
    btn.disabled = true;
    btn.textContent = t('store.placing');

    const order = {
      customer: f,
      items: valid.map(l => ({
        dressId: l.d.id,
        title: dressTitle(l.d),
        mode: l.c.mode,
        price: l.price,
        deposit: l.deposit,
        rentDuration: l.c.mode === 'rent' ? (l.d.rentDuration || '') : ''
      })),
      subtotal,
      depositTotal,
      total: subtotal + depositTotal,
      paymentMethod: 'cod',
      status: 'new',
      lang: i18n.lang,
      createdAt: new Date().toISOString()
    };

    try {
      const ref = await db.collection('orders').add(order);
      cart = [];
      saveCart();
      rememberOrder(ref.id);
      const url = trackingUrl(ref.id);
      elCartContent.innerHTML = `
        <div class="store-success">
          <div class="big">✨</div>
          <h2 class="store-h2 brand-title" style="margin-inline:0">${esc(t('store.successTitle'))}</h2>
          <p>${esc(t('store.successMsg'))}</p>
          <p><strong>${esc(t('store.orderNo'))}: ${esc(ref.id.slice(0, 8).toUpperCase())}</strong></p>
          <div class="track-link-box">
            <input class="store-input" id="successTrackUrl" value="${esc(url)}" readonly />
            <button type="button" class="store-btn" id="btnCopyTrack">${esc(t('store.copyLink'))}</button>
          </div>
          <button type="button" class="store-btn" id="btnTrackNow">${esc(t('store.trackNow'))}</button>
          <button type="button" class="store-btn store-btn-ghost" id="btnShareTrackWa">${esc(t('store.shareWa'))}</button>
          <button type="button" class="store-btn store-btn-ghost" id="btnSuccessClose">${esc(t('store.continue'))}</button>
        </div>`;
      $('btnSuccessClose').addEventListener('click', () => elCartOverlay.classList.remove('active'));
      $('btnCopyTrack').addEventListener('click', () => copyText(url));
      $('btnTrackNow').addEventListener('click', () => { elCartOverlay.classList.remove('active'); openTracking(ref.id); });
      $('btnShareTrackWa').addEventListener('click', () => shareWa(url));
    } catch (e) {
      console.error('Order error:', e);
      err.textContent = t('store.errFail');
      btn.disabled = false;
      btn.textContent = t('store.placeOrder');
    }
  }

  // ---------- order tracking ----------
  const ORDERS_KEY = 'once_gown_orders';
  const elTrackOverlay = $('trackOverlay');
  const elTrackContent = $('trackContent');
  const elBtnMyOrders = $('btnMyOrders');
  let trackUnsub = null;
  let trackedId = null;
  let trackedData = null;

  function myOrderIds() {
    try { return JSON.parse(localStorage.getItem(ORDERS_KEY)) || []; } catch (e) { return []; }
  }
  function rememberOrder(id) {
    const ids = myOrderIds().filter(x => x !== id);
    ids.unshift(id);
    try { localStorage.setItem(ORDERS_KEY, JSON.stringify(ids.slice(0, 20))); } catch (e) { /* ignore */ }
    refreshMyOrdersBtn();
  }
  function refreshMyOrdersBtn() {
    elBtnMyOrders.classList.toggle('hidden', myOrderIds().length === 0);
  }
  function trackingUrl(id) {
    return window.location.origin + window.location.pathname + '?order=' + id;
  }
  function copyText(text) {
    const done = () => toast(t('store.copied'));
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done);
    else done();
  }
  function shareWa(url) {
    window.open('https://wa.me/?text=' + encodeURIComponent(`${t('store.waShareText')} ${url}`), '_blank');
  }

  function closeTracking() {
    elTrackOverlay.classList.remove('active');
    if (trackUnsub) { trackUnsub(); trackUnsub = null; }
    trackedId = null;
    trackedData = null;
  }

  function openTracking(id) {
    if (trackUnsub) { trackUnsub(); trackUnsub = null; }
    trackedId = id;
    trackedData = null;
    elTrackContent.innerHTML = `<div class="store-state">${esc(t('store.trackLoading'))}</div>`;
    elTrackOverlay.classList.add('active');
    if (typeof db === 'undefined' || !db) return;
    trackUnsub = db.collection('orders').doc(id).onSnapshot(doc => {
      if (!doc.exists) {
        elTrackContent.innerHTML = `<div class="store-state">❌ ${esc(t('store.orderNotFound'))}</div>`;
        return;
      }
      trackedData = doc.data();
      renderTracking();
    }, err => {
      console.error('Tracking error:', err);
      elTrackContent.innerHTML = `<div class="store-state">⚠️ ${esc(err.message)}</div>`;
    });
  }

  function renderTracking() {
    const o = trackedData;
    if (!o) return;
    const id = trackedId;
    const status = o.status || 'new';
    const steps = ['new', 'confirmed', 'delivered'];
    const reached = steps.indexOf(status);
    const cancelled = status === 'cancelled';
    const c = o.customer || {};
    const url = trackingUrl(id);
    const when = o.createdAt ? new Date(o.createdAt).toLocaleString(isAr() ? 'ar-EG' : 'en-GB') : '';

    elTrackContent.innerHTML = `
      <h2 class="store-h2 brand-title">${esc(t('store.trackTitle'))}</h2>
      <p style="margin:0 0 10px;"><strong>${esc(t('store.orderNo'))}: ${esc(id.slice(0, 8).toUpperCase())}</strong>
        <span class="store-card-meta"> • ${esc(when)}</span></p>
      ${cancelled
        ? `<div class="track-banner cancelled">❌ ${esc(t('store.cancelled'))} — ${esc(t('store.stepDesc.cancelled'))}</div>`
        : `<div class="track-steps">${steps.map((st, i) => `
            <div class="track-step ${i <= reached ? 'done' : ''}">
              <div class="track-dot">${i <= reached ? '✓' : i + 1}</div>${esc(t('store.step.' + st))}
            </div>`).join('')}</div>
           <div class="track-banner">${esc(t('store.stepDesc.' + status))}</div>`}
      <div style="margin-bottom:10px;"><strong>${esc(t('store.orderedItems'))}</strong>
        ${(o.items || []).map(it => `
          <div class="store-card-meta" style="padding:4px 0;">
            ${esc(it.title)} • ${esc(it.mode === 'rent' ? t('store.optRent') : t('store.optBuy'))} • ${money(it.price)}
            ${it.deposit ? ` + ${esc(t('store.deposit'))} ${money(it.deposit)}` : ''}
          </div>`).join('')}
      </div>
      <div class="cart-totals"><div class="grand"><span>${esc(t('store.grandTotal'))}</span><span>${money(o.total)}</span></div></div>
      <div class="store-card-meta" style="margin-bottom:12px;">${esc(t('store.deliveryTo'))}: ${esc(c.name)} — ${esc([c.governorate, c.city, c.address].filter(Boolean).join(' - '))}</div>
      <div class="track-link-box">
        <input class="store-input" value="${esc(url)}" readonly />
        <button type="button" class="store-btn" id="btnTrackCopy">${esc(t('store.copyLink'))}</button>
      </div>
      <button type="button" class="store-btn store-btn-ghost" id="btnTrackWa">${esc(t('store.shareWa'))}</button>`;
    $('btnTrackCopy').addEventListener('click', () => copyText(url));
    $('btnTrackWa').addEventListener('click', () => shareWa(url));
  }

  function openMyOrders() {
    const ids = myOrderIds();
    if (ids.length === 1) { openTracking(ids[0]); return; }
    if (trackUnsub) { trackUnsub(); trackUnsub = null; }
    trackedId = null;
    trackedData = null;
    elTrackContent.innerHTML = `
      <h2 class="store-h2 brand-title">${esc(t('store.myOrders'))}</h2>
      ${ids.length ? ids.map(id => `<button type="button" class="my-order-row" data-id="${esc(id)}"><strong>#${esc(id.slice(0, 8).toUpperCase())}</strong><span>${esc(t('store.trackNow'))} ›</span></button>`).join('')
                   : `<div class="store-state">${esc(t('store.noOrders'))}</div>`}`;
    elTrackContent.querySelectorAll('.my-order-row').forEach(b => b.addEventListener('click', () => openTracking(b.dataset.id)));
    elTrackOverlay.classList.add('active');
  }

  elBtnMyOrders.addEventListener('click', openMyOrders);
  $('btnCloseTrack').addEventListener('click', closeTracking);
  elTrackOverlay.addEventListener('click', e => { if (e.target === elTrackOverlay) closeTracking(); });
  refreshMyOrdersBtn();

  // ---------- overlays + language ----------
  $('btnOpenCart').addEventListener('click', openCart);
  $('btnCloseCart').addEventListener('click', () => elCartOverlay.classList.remove('active'));
  $('btnCloseProduct').addEventListener('click', () => elProductOverlay.classList.remove('active'));
  [elCartOverlay, elProductOverlay].forEach(o => o.addEventListener('click', e => { if (e.target === o) o.classList.remove('active'); }));

  $('langSwitchBtn').addEventListener('click', e => {
    const opt = e.target.closest('[data-lang]');
    i18n.setLanguage(opt ? opt.dataset.lang : (i18n.lang === 'en' ? 'ar' : 'en'));
  });
  window.addEventListener('languageChanged', () => {
    fillFilterOptions();
    renderGrid();
    if (elCartOverlay.classList.contains('active')) renderCart();
    if (elProductOverlay.classList.contains('active')) elProductOverlay.classList.remove('active');
    if (elTrackOverlay.classList.contains('active') && trackedData) renderTracking();
  });

  i18n.setLanguage(i18n.lang);
  saveCart();
  startListener();

  const orderParam = new URLSearchParams(window.location.search).get('order');
  if (orderParam) openTracking(orderParam);
});
