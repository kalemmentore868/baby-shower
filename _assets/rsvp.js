(() => {
  "use strict";
  const form = document.getElementById("rsvp-form");
  const guestName = document.getElementById("guest-name");
  const button = form.querySelector('button[type="submit"]');
  const status = document.getElementById("submission-status");
  const controls = [...form.querySelectorAll("input, button")];
  let sending = false;
  let submitted = false;
  let pendingSubmission;

  function showStatus(message) {
    status.textContent = message;
    status.hidden = false;
    status.scrollIntoView({ block: "nearest" });
  }

  function validateName() {
    guestName.setCustomValidity(guestName.value.trim() ? "" : "Please enter your name.");
  }
  guestName.addEventListener("input", validateName);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending || submitted) return;
    validateName();
    if (!form.reportValidity()) return;

    const config = window.RSVP_CONFIG;
    if (!config?.supabaseUrl || !config.publishableKey?.startsWith("sb_publishable_")) {
      showStatus("RSVP submissions will open soon. Your response has not been sent.");
      return;
    }

    const data = new FormData(form);
    const fields = {
      guest_name: String(data.get("name")).trim(),
      attending: data.get("attendance") === "yes",
      phone: String(data.get("phone") || "").trim() || null,
    };
    const signature = JSON.stringify(fields);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    sending = true;
    controls.forEach((control) => { control.disabled = true; });
    button.textContent = "Sending…";
    form.setAttribute("aria-busy", "true");
    showStatus("Sending your RSVP…");

    try {
      // Reuse this ID for an unchanged retry if a response was lost in transit.
      if (!pendingSubmission || pendingSubmission.signature !== signature) {
        pendingSubmission = { signature, id: crypto.randomUUID() };
      }
      const response = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}/rest/v1/baby_shower_rsvps`, {
        method: "POST",
        headers: {
          apikey: config.publishableKey,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({ id: pendingSubmission.id, ...fields }),
        signal: controller.signal,
        credentials: "omit",
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        const alreadySaved = response.status === 409 && error.code === "23505" &&
          String(error.message).includes("baby_shower_rsvps_pkey");
        if (!alreadySaved) throw new Error("RSVP could not be confirmed");
      }
      submitted = true;
      button.textContent = "RSVP sent";
      showStatus(fields.attending
        ? "Thank you! Your RSVP is saved. We can’t wait to celebrate with you!"
        : "Thank you for letting us know. Your RSVP is saved—you’ll be missed!");
    } catch {
      button.textContent = "Submit";
      showStatus("We couldn’t confirm your RSVP. Please check your connection and try again.");
    } finally {
      clearTimeout(timeout);
      sending = false;
      form.removeAttribute("aria-busy");
      if (!submitted) controls.forEach((control) => { control.disabled = false; });
    }
  });
})();
