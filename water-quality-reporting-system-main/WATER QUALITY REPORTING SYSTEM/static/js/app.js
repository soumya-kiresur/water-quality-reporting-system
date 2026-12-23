/* =====================================================================
   AquaWatch Core Frontend Utilities (app.js)
   ===================================================================== */

window.AquaApp = (function () {
  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function badgeClass(status) {
    return "badge badge-" + String(status || "").toLowerCase().replace(/\s+/g, "-");
  }

  function classifyWater(ph, tds) {
    const p = Number(ph);
    const t = Number(tds);
    if (Number.isNaN(p) || Number.isNaN(t)) return null;
    if (p < 6.0 || p > 9.0 || t > 1000) return "Unsafe";
    if (p >= 6.5 && p <= 8.5 && t <= 500) return "Safe";
    return "Moderate";
  }

  function toast(message, type = "info", duration = 4200) {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.innerHTML = `
      <span>${escapeHtml(message)}</span>
      <button type="button" class="alert-close" aria-label="Close">&times;</button>
    `;
    const close = () => {
      el.style.opacity = "0";
      el.style.transform = "translateX(20px)";
      setTimeout(() => el.remove(), 180);
    };
    el.querySelector(".alert-close").addEventListener("click", close);
    container.appendChild(el);
    if (duration > 0) setTimeout(close, duration);
  }

  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove("open");
    document.body.style.overflow = "";
  }

  function confirmDialog({ title = "Confirm Action", message = "Are you sure?", okText = "Delete" }) {
    return new Promise((resolve) => {
      const titleEl = document.getElementById("confirmTitle");
      const msgEl = document.getElementById("confirmMessage");
      const okBtn = document.getElementById("confirmOkBtn");
      const overlay = document.getElementById("confirmModal");
      if (!overlay) {
        resolve(window.confirm(message));
        return;
      }

      titleEl.textContent = title;
      msgEl.textContent = message;
      okBtn.textContent = okText;
      openModal("confirmModal");

      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        closeModal("confirmModal");
        okBtn.removeEventListener("click", onOk);
        overlay.removeEventListener("click", onBackdrop);
        overlay.querySelectorAll("[data-close-modal='confirmModal']").forEach((b) =>
          b.removeEventListener("click", onCancel)
        );
        resolve(result);
      };

      const onOk = () => finish(true);
      const onCancel = () => finish(false);
      const onBackdrop = (e) => {
        if (e.target === overlay) finish(false);
      };

      okBtn.addEventListener("click", onOk);
      overlay.addEventListener("click", onBackdrop);
      overlay.querySelectorAll("[data-close-modal='confirmModal']").forEach((b) =>
        b.addEventListener("click", onCancel)
      );
    });
  }

  async function api(url, options = {}) {
    const cfg = {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    };
    if (cfg.body && typeof cfg.body === "object") {
      cfg.body = JSON.stringify(cfg.body);
    }
    const res = await fetch(url, cfg);
    const data = await res.json().catch(() => ({ ok: false, error: "Unexpected server response." }));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function debounce(fn, delay = 250) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  // Wire global UI controls on load
  document.addEventListener("DOMContentLoaded", () => {
    // Mobile navbar toggle
    const navToggle = document.getElementById("navToggle");
    const mobileMenu = document.getElementById("mobileMenu");
    if (navToggle && mobileMenu) {
      navToggle.addEventListener("click", () => {
        const isOpen = mobileMenu.classList.toggle("open");
        navToggle.setAttribute("aria-expanded", String(isOpen));
      });
    }

    // Dismiss flash alerts
    document.querySelectorAll(".alert .alert-close").forEach((btn) => {
      btn.addEventListener("click", () => btn.closest(".alert")?.remove());
    });

    // Global modal close handlers
    document.addEventListener("click", (e) => {
      const closeTarget = e.target.closest("[data-close-modal]");
      if (closeTarget) {
        closeModal(closeTarget.dataset.closeModal);
        return;
      }
      if (e.target.classList.contains("modal-overlay")) {
        closeModal(e.target.id);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-overlay.open").forEach((m) => closeModal(m.id));
      }
    });
  });

  return { escapeHtml, badgeClass, classifyWater, toast, openModal, closeModal, confirmDialog, api, debounce };
})();
