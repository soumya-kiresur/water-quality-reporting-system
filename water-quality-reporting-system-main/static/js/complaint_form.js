/* Complaint Registration Form: Validation & Live Duplicate Check */
document.addEventListener("DOMContentLoaded", () => {
  const { api, escapeHtml, debounce, badgeClass } = window.AquaApp;
  const form = document.getElementById("complaintForm");
  if (!form) return;

  const villageEl = document.getElementById("village_ward");
  const problemEl = document.getElementById("water_problem");
  const locationEl = document.getElementById("location");
  const descEl = document.getElementById("description");
  const descCount = document.getElementById("descCount");
  const dupBox = document.getElementById("liveDuplicateBox");
  const similarCard = document.getElementById("similarIssuesCard");
  const similarList = document.getElementById("similarIssuesList");

  function updateCharCount() {
    const len = descEl.value.trim().length;
    descCount.textContent = len < 12 ? `${len} / 12 min chars` : `${len} chars (ready)`;
    descCount.style.color = len >= 12 ? "#047857" : "#64748b";
  }

  const checkDuplicate = debounce(async () => {
    const village = villageEl.value.trim();
    const problem = problemEl.value.trim();
    const location = locationEl.value.trim();

    if (!village || !problem) {
      dupBox.style.display = "none";
      similarCard.style.display = "none";
      return;
    }

    try {
      const params = new URLSearchParams({ village_ward: village, water_problem: problem, location });
      const data = await api(`/api/complaints/check-duplicate?${params.toString()}`);

      if (data.duplicate) {
        const d = data.duplicate;
        dupBox.style.display = "block";
        dupBox.innerHTML = `
          <strong>Possible Duplicate Detected:</strong>
          Active complaint <strong>${escapeHtml(d.complaint_code)}</strong> (${escapeHtml(d.status)})
          was already reported for <strong>${escapeHtml(d.village_ward)}</strong> &mdash;
          ${escapeHtml(d.location)}.
          <a href="/complaints?highlight=${encodeURIComponent(d.complaint_code)}" class="fw-bold" style="margin-left:6px;">
            View Existing Complaint &rarr;
          </a>`;
      } else {
        dupBox.style.display = "none";
      }

      if (data.similar && data.similar.length > 0) {
        similarCard.style.display = "block";
        similarList.innerHTML = data.similar
          .map(
            (s) => `
            <div style="padding:9px 0; border-bottom:1px solid var(--slate-100); font-size:0.83rem;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                <a href="/complaints?highlight=${encodeURIComponent(s.complaint_code)}" class="fw-bold">${escapeHtml(s.complaint_code)}</a>
                <span class="${badgeClass(s.status)}">${escapeHtml(s.status)}</span>
              </div>
              <div class="text-muted mt-1">${escapeHtml(s.location)}</div>
            </div>`
          )
          .join("");
      } else {
        similarCard.style.display = "none";
      }
    } catch {
      // Silently ignore if offline
    }
  }, 350);

  villageEl.addEventListener("input", checkDuplicate);
  problemEl.addEventListener("change", checkDuplicate);
  locationEl.addEventListener("input", checkDuplicate);
  descEl.addEventListener("input", updateCharCount);
  updateCharCount();

  // Client-side validation before submit
  form.addEventListener("submit", (e) => {
    const name = document.getElementById("resident_name").value.trim();
    const mobile = document.getElementById("mobile").value.trim();
    const village = villageEl.value.trim();
    const problem = problemEl.value.trim();
    const location = locationEl.value.trim();
    const desc = descEl.value.trim();

    const setErr = (id, msg) => {
      document.getElementById("err_" + id).textContent = msg;
      document.getElementById(id).classList.toggle("is-invalid", Boolean(msg));
    };

    let valid = true;
    const checks = [
      ["resident_name", name.length < 2 ? "Resident name must be at least 2 characters." : ""],
      ["mobile", mobile && !/^[6-9]\d{9}$/.test(mobile) ? "Enter a valid 10-digit mobile number." : ""],
      ["village_ward", village.length < 2 ? "Please select your village or ward." : ""],
      ["water_problem", !problem ? "Please choose a water problem category." : ""],
      ["location", location.length < 3 ? "Please enter a specific location or landmark." : ""],
      ["description", desc.length < 12 ? "Please describe the problem in at least 12 characters." : ""],
    ];

    checks.forEach(([id, msg]) => {
      setErr(id, msg);
      if (msg) valid = false;
    });

    if (!valid) {
      e.preventDefault();
      window.AquaApp.toast("Please correct the highlighted form errors.", "error");
    }
  });

  form.addEventListener("reset", () => {
    setTimeout(() => {
      dupBox.style.display = "none";
      similarCard.style.display = "none";
      updateCharCount();
      form.querySelectorAll(".field-error").forEach((el) => (el.textContent = ""));
      form.querySelectorAll(".is-invalid").forEach((el) => el.classList.remove("is-invalid"));
    }, 0);
  });
});
