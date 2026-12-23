/* Complaint Reports Tracking Page */
document.addEventListener("DOMContentLoaded", () => {
  const { escapeHtml, badgeClass, debounce, openModal } = window.AquaApp;
  const allComplaints = window.COMPLAINTS_DATA || [];
  const highlightCode = window.HIGHLIGHT_CODE || "";

  const searchInput = document.getElementById("cmpSearch");
  const statusSelect = document.getElementById("cmpStatusFilter");
  const villageSelect = document.getElementById("cmpVillageFilter");
  const problemSelect = document.getElementById("cmpProblemFilter");
  const resetBtn = document.getElementById("cmpResetBtn");
  const tbody = document.getElementById("complaintsTableBody");
  const countLabel = document.getElementById("cmpCountLabel");
  const exportBtn = document.getElementById("exportComplaintsBtn");

  function renderTable() {
    const q = (searchInput.value || "").trim().toLowerCase();
    const st = statusSelect.value;
    const v = villageSelect.value;
    const prob = problemSelect.value;

    const filtered = allComplaints.filter((c) => {
      if (st !== "all" && c.status !== st) return false;
      if (v !== "all" && c.village_ward !== v) return false;
      if (prob !== "all" && c.water_problem !== prob) return false;
      if (q) {
        const hay = `${c.complaint_code} ${c.resident_name} ${c.village_ward} ${c.water_problem} ${c.location} ${c.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (exportBtn) {
      exportBtn.href = `/api/complaints/export?village=${encodeURIComponent(v)}&status=${encodeURIComponent(st)}`;
    }

    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" class="empty-state">
            <h4>No matching complaints</h4>
            <p>Try clearing filters or searching with a different keyword.</p>
          </td>
        </tr>`;
    } else {
      tbody.innerHTML = filtered
        .map((c) => {
          const isHl = highlightCode && c.complaint_code === highlightCode;
          return `
            <tr class="${isHl ? "row-highlight" : ""}">
              <td><span class="code-badge">${escapeHtml(c.complaint_code)}</span></td>
              <td class="fw-bold" style="color:var(--slate-900);">${escapeHtml(c.resident_name)}</td>
              <td>
                <div>${escapeHtml(c.village_ward)}</div>
                <div class="text-sm text-muted">${escapeHtml(c.location)}</div>
              </td>
              <td>${escapeHtml(c.water_problem)}</td>
              <td>${escapeHtml(String(c.created_at).slice(0, 10))}</td>
              <td><span class="${badgeClass(c.status)}">${escapeHtml(c.status)}</span></td>
              <td><button type="button" class="btn btn-outline btn-sm view-complaint-btn" data-id="${c.id}">View</button></td>
            </tr>`;
        })
        .join("");
    }
    countLabel.textContent = `Showing ${filtered.length} of ${allComplaints.length} complaint(s)`;
  }

  function showDetail(complaintId) {
    const c = allComplaints.find((item) => String(item.id) === String(complaintId));
    if (!c) return;

    document.getElementById("cdTitle").textContent = c.water_problem;
    document.getElementById("cdCode").textContent = `${c.complaint_code} • Reported on ${c.created_at}`;

    const stepPending = c.status === "Pending" ? "current" : "done";
    const stepProgress = c.status === "In Progress" ? "current" : c.status === "Resolved" ? "done" : "";
    const stepResolved = c.status === "Resolved" ? "done" : "";

    document.getElementById("cdBody").innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="text-sm fw-bold text-muted">Current Status</span>
        <span class="${badgeClass(c.status)}" style="font-size:0.84rem; padding:5px 14px;">${escapeHtml(c.status)}</span>
      </div>

      <div class="timeline">
        <div class="timeline-step ${stepPending}">1. Pending</div>
        <div class="timeline-step ${stepProgress}">2. In Progress</div>
        <div class="timeline-step ${stepResolved}">3. Resolved</div>
      </div>

      <div class="detail-grid">
        <div class="detail-item">
          <div class="detail-label">Resident Name</div>
          <div class="detail-val">${escapeHtml(c.resident_name)}</div>
        </div>
        <div class="detail-item">
          <div class="detail-label">Village / Ward</div>
          <div class="detail-val">${escapeHtml(c.village_ward)}</div>
        </div>
        <div class="detail-item full">
          <div class="detail-label">Location / Landmark</div>
          <div class="detail-val">${escapeHtml(c.location)}</div>
        </div>
        <div class="detail-item full">
          <div class="detail-label">Problem Description</div>
          <div class="detail-val" style="font-weight:500;">${escapeHtml(c.description)}</div>
        </div>
        <div class="detail-item full" style="background:var(--blue-50); border-color:#bae6fd;">
          <div class="detail-label" style="color:var(--blue-800);">Officer / Admin Remarks</div>
          <div class="detail-val" style="font-weight:500;">${escapeHtml(c.admin_remarks || "No officer update posted yet. Our team will review this shortly.")}</div>
        </div>
      </div>
    `;
    openModal("complaintDetailModal");
  }

  tbody.addEventListener("click", (e) => {
    const btn = e.target.closest(".view-complaint-btn");
    if (btn) showDetail(btn.dataset.id);
  });

  searchInput.addEventListener("input", debounce(renderTable, 120));
  statusSelect.addEventListener("change", renderTable);
  villageSelect.addEventListener("change", renderTable);
  problemSelect.addEventListener("change", renderTable);

  resetBtn.addEventListener("click", () => {
    searchInput.value = "";
    statusSelect.value = "all";
    villageSelect.value = "all";
    problemSelect.value = "all";
    renderTable();
  });

  // If redirected after new submission, scroll & highlight
  if (highlightCode) {
    const match = allComplaints.find((c) => c.complaint_code === highlightCode);
    if (match) {
      showDetail(match.id);
    }
  }
});
