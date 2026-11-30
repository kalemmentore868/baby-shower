(() => {
  "use strict";
  const config = window.RSVP_CONFIG;
  const grid = document.getElementById("gift-grid");
  const template = document.getElementById("gift-template");
  const loadState = document.getElementById("load-state");
  const loadMessage = document.getElementById("load-message");
  const retry = document.getElementById("retry-load");
  const count = document.getElementById("gift-count");
  const filters = [...document.querySelectorAll("[data-category]")];
  const dialog = document.getElementById("reserve-dialog");
  const form = document.getElementById("reserve-form");
  const name = document.getElementById("reservation-name");
  const quantity = document.getElementById("reservation-quantity");
  const error = document.getElementById("reservation-error");
  const confirm = document.getElementById("confirm-reservation");
  const close = document.getElementById("close-dialog");
  const success = document.getElementById("reservation-success");
  const entry = document.getElementById("reservation-entry");
  let gifts = [], category = "All", selected, trigger, pending, sending = false, loadVersion = 0;
  const fallbacks = {Feeding:"bottles",Clothing:"onesie","Bath time":"towel",Sleep:"sleep-sack",Outings:"bag"};

  class RegistryError extends Error {
    constructor(message, code) { super(message); this.code = code; }
  }
  async function rpc(method, payload = {}) {
    if (!config?.supabaseUrl || !config.publishableKey?.startsWith("sb_publishable_")) throw new Error("Registry unavailable");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/${method}`, {
        method:"POST", headers:{apikey:config.publishableKey,"Content-Type":"application/json"},
        body:JSON.stringify(payload), credentials:"omit", signal:controller.signal,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new RegistryError("Reservation failed", result?.code);
      return result;
    } finally { clearTimeout(timer); }
  }
  function safeUrl(value, local = false) {
    if (typeof value !== "string" || !value) return null;
    try {
      const url = new URL(value, location.origin);
      if (url.protocol === "https:" || (local && value.startsWith("/") && !value.startsWith("//") && url.origin === location.origin)) return url.href;
    } catch {}
    return null;
  }
  function render() {
    const visible = gifts.filter(gift => category === "All" || gift.category === category);
    const fragment = document.createDocumentFragment();
    for (const gift of visible) {
      const card = template.content.cloneNode(true);
      const article = card.querySelector("article");
      article.dataset.giftId = gift.id;
      card.querySelector("h3").textContent = gift.name;
      card.querySelector(".gift-category").textContent = gift.category;
      card.querySelector(".gift-description").textContent = gift.description;
      const img = card.querySelector("img");
      const fallback = `/_assets/registry/${fallbacks[gift.category] || "bag"}.svg`;
      img.src = safeUrl(gift.image_url, true) || fallback;
      img.alt = gift.image_url?.endsWith(".svg") || !gift.image_url ? `Illustration for ${gift.name}` : gift.name;
      img.addEventListener("error", () => { img.src = fallback; img.alt = `Illustration for ${gift.name}`; }, {once:true});
      card.querySelector(".availability-text").textContent = gift.remaining > 0 ? `${gift.remaining} still needed` : "All taken care of";
      card.querySelector(".quantity-text").textContent = `${gift.reserved_quantity} of ${gift.quantity_needed} reserved`;
      card.querySelector(".reserved-badge").hidden = gift.remaining > 0;
      const button = card.querySelector(".reserve-button");
      button.dataset.giftId = gift.id;
      button.disabled = gift.remaining < 1;
      button.textContent = gift.remaining > 0 ? "Reserve this gift" : "Fully reserved";
      button.setAttribute("aria-label", gift.remaining > 0 ? `Reserve ${gift.name}` : `${gift.name} is fully reserved`);
      button.addEventListener("click", () => openReservation(gift, button));
      const shop = safeUrl(gift.shopping_url);
      if (shop) { const link = card.querySelector(".shop-link"); link.href = shop; link.hidden = false; link.setAttribute("aria-label", `View ${gift.name} in shop (opens a new tab)`); }
      if (gift.estimated_price != null) {
        try { const price = card.querySelector(".gift-price"); price.textContent = `Approx. ${new Intl.NumberFormat("en-TT", {style:"currency",currency:gift.currency || "TTD",maximumFractionDigits:2}).format(gift.estimated_price)}`; price.hidden = false; } catch {}
      }
      fragment.append(card);
    }
    grid.replaceChildren(fragment);
    count.textContent = `${visible.length} ${visible.length === 1 ? "gift" : "gifts"}`;
    loadState.hidden = visible.length > 0;
    loadMessage.textContent = category === "All" ? "Our wishlist is being put together. Please check back soon." : "No gifts in this category yet.";
    retry.hidden = true;
  }
  async function loadGifts({quiet = false} = {}) {
    const version = ++loadVersion;
    if (!quiet) { grid.setAttribute("aria-busy", "true"); loadState.hidden = false; loadMessage.textContent = "Gathering the little wishlist…"; retry.hidden = true; }
    try {
      const result = await rpc("get_registry_gifts");
      if (!Array.isArray(result)) throw new Error("Invalid registry response");
      if (version !== loadVersion) return;
      gifts = result; render();
    } catch {
      if (version !== loadVersion) return;
      if (!quiet || gifts.length === 0) { loadState.hidden = false; loadMessage.textContent = "We couldn’t load the wishlist. Please check your connection and try again."; retry.hidden = false; }
    } finally { if (version === loadVersion) grid.setAttribute("aria-busy", "false"); }
  }
  function setQuantity(remaining) {
    quantity.replaceChildren(...Array.from({length:Math.max(0, remaining)}, (_, i) => new Option(String(i+1),String(i+1))));
  }
  function openReservation(gift, button) {
    selected = gift; trigger = button; pending = null; form.reset(); name.setCustomValidity("");
    setQuantity(gift.remaining); entry.hidden = false; success.hidden = true; error.hidden = true;
    document.getElementById("dialog-title").textContent = gift.name;
    confirm.textContent = "Confirm reservation"; confirm.disabled = false;
    dialog.setAttribute("aria-labelledby", "dialog-title"); dialog.setAttribute("aria-describedby", "dialog-intro");
    dialog.showModal(); name.focus();
  }
  function closeReservation() { if (!sending) dialog.close(); }
  close.addEventListener("click", closeReservation);
  document.getElementById("done-reserving").addEventListener("click", closeReservation);
  dialog.addEventListener("cancel", event => { if (sending) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    const replacement = [...grid.querySelectorAll(".reserve-button")].find(button => button.dataset.giftId === selected?.id && !button.disabled);
    if (trigger?.isConnected && !trigger.disabled) trigger.focus();
    else if (replacement) replacement.focus();
    else filters.find(button => button.getAttribute("aria-pressed") === "true")?.focus();
  });
  name.addEventListener("input", () => name.setCustomValidity(name.value.trim() ? "" : "Please enter your name."));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (sending || !selected) return;
    name.setCustomValidity(name.value.trim() ? "" : "Please enter your name.");
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const fields = {p_gift_id:selected.id,p_guest_name:String(data.get("name")).trim(),p_phone:String(data.get("phone") || "").trim() || null,p_quantity:Number(data.get("quantity"))};
    const signature = JSON.stringify(fields);
    sending = true; error.hidden = true; close.disabled = true;
    [...form.elements].forEach(element => { element.disabled = true; });
    form.setAttribute("aria-busy", "true"); confirm.textContent = "Reserving…";
    try {
      if (!pending || pending.signature !== signature) pending = {signature,id:crypto.randomUUID()};
      const result = await rpc("reserve_registry_gift", {...fields,p_request_id:pending.id});
      if (!result?.ok) throw new Error("Reservation not confirmed");
      entry.hidden = true; success.hidden = false;
      dialog.setAttribute("aria-labelledby", "success-title"); dialog.removeAttribute("aria-describedby");
      document.getElementById("success-message").textContent = `${fields.p_quantity} × ${selected.name} is reserved for you.`;
      success.focus();
      await loadGifts({quiet:true});
    } catch (cause) {
      error.hidden = false;
      if (cause.code === "P0001" || cause.code === "22023") {
        error.textContent = "This gift’s availability has changed. Please check the wishlist and try another gift or quantity.";
        await loadGifts({quiet:true});
        const latest = gifts.find(gift => gift.id === selected.id);
        setQuantity(latest?.remaining || 0);
      } else {
        error.textContent = "We couldn’t confirm your reservation. Please check your connection and try again. Your details are still here.";
      }
    } finally {
      sending = false; close.disabled = false; form.removeAttribute("aria-busy");
      [...form.elements].forEach(element => { element.disabled = false; });
      confirm.disabled = quantity.options.length === 0; confirm.textContent = "Confirm reservation";
    }
  });
  for (const button of filters) button.addEventListener("click", () => {
    category = button.dataset.category;
    filters.forEach(filter => filter.setAttribute("aria-pressed", String(filter === button)));
    if (gifts.length) render();
  });
  retry.addEventListener("click", () => loadGifts());
  window.addEventListener("focus", () => { if (!dialog.open) loadGifts({quiet:true}); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !dialog.open) loadGifts({quiet:true}); });
  loadGifts();
})();
