/* Admin Dashboard: Tabs, CRUD for Water Reports, Complaint Status Updates & Villages */
document.addEventListener("DOMContentLoaded", () => {
  const { api, escapeHtml, badgeClass, classifyWater, toast, openModal, closeModal, confirmDialog, debounce } = window.AquaApp;
  const init = window.ADMIN_INIT || {};

  let stats = init.stats || {};
  let reports = init.reports || [];
  let complaints = init.complaints || [];
  let villages = init.villages || [];
  const today = init.today || new Date().toISOString().slice(0, 10);

  // --- Tabs ---
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab)?.classList.add("active");
    });
  });

  // --- Refresh Stats & Charts ---
  function drawCharts() {
    if (!window.AquaCharts) return;
    const problems = (stats.problem_breakdown || []).map((p) => ({
      label: p.water_problem,
      value: Number(p.count) || 0,
    }));
    AquaCharts.renderHorizontalBar("adminProblemBar", problems, {
      emptyText: "No complaints recorded yet",
    });

    AquaCharts.renderDonut(
      "adminComplaintDonut",
      [
        { label: "Pending", value: stats.pending_complaints || 0, color: "#d97706" },
        { label: "In Progress", value: stats.in_progress_complaints || 0, color: "#0284c7" },
        { label: "Resolved", value: stats.resolved_complaints || 0, color: "#059669" },
      ],
      {
        centerValue: `${stats.resolution_rate || 0}%`,
        centerLabel: "RESOLVED",
        legendId: "adminComplaintLegend",
      }
    );
  }

  function updateKPIs() {
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    set("admTotalTests", stats.total_tests || 0);
    set("admSafeRate", `${stats.safe_rate || 0}%`);
    set("admUnsafeTests", stats.unsafe_tests || 0);
    set("admPending", stats.pending_complaints || 0);
    set("admInProgress", stats.in_progress_complaints || 0);
    set("admResolved", stats.resolved_complaints || 0);
    set("admResRate", `${stats.resolution_rate || 0}%`);
    set("tabCountComplaints", complaints.length);
    set("tabCountReports", reports.length);
    set("tabCountVillages", villages.length);
    drawCharts();
  }

  async function refreshStats() {
    try {
      const res = await api("/api/stats");
      stats = res.stats;
      villages = stats.villages || villages;
      updateKPIs();
      renderVillagesTable();
    } catch (err) {
      console.error("Failed to refresh stats:", err);
    }
  }

  // --- Complaints Table ---
  const cmpBody = document.getElementById("admComplaintsBody");
  const cmpSearch = document.getElementById("admCmpSearch");
  const cmpStatusFilter = document.getElementById("admCmpStatusFilter");

  function renderComplaintsTable() {
    const q = (cmpSearch.value || "").trim().toLowerCase();
    const st = cmpStatusFilter.value;
    const filtered = complaints.filter((c) => {
      if (st !== "all" && c.status !== st) return false;
      if (q) {
        const hay = `${c.complaint_code} ${c.resident_name} ${c.village_ward} ${c.water_problem} ${c.location}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      cmpBody.innerHTML = `<tr><td colspan="7" class="empty-state">No matching complaints.</td></tr>`;
      return;
    }

    cmpBody.innerHTML = filtered
      .map(
        (c) => `
        <tr data-id="${c.id}">
          <td><span class="code-badge">${escapeHtml(c.complaint_code)}</span></td>
          <td>
            <div class="fw-bold" style="color:var(--slate-900);">${escapeHtml(c.resident_name)}</div>
            <div class="text-sm text-muted">${escapeHtml(c.mobile || "—")}</div>
          </td>
          <td>
            <div class="fw-bold">${escapeHtml(c.village_ward)}</div>
            <div class="text-sm text-muted">${escapeHtml(c.location)}</div>
          </td>
          <td>${escapeHtml(c.water_problem)}</td>
          <td>${escapeHtml(String(c.created_at).slice(0, 10))}</td>
          <td>
            <select class="status-select adm-status-select" data-id="${c.id}">
              ${["Pending", "In Progress", "Resolved"]
                .map((s) => `<option value="${s}" ${c.status === s ? "selected" : ""}>${s}</option>`)
                .join("")}
            </select>
          </td>
          <td>
            <div class="actions-cell">
              <button type="button" class="btn btn-outline btn-sm adm-edit-cmp-btn" data-id="${c.id}">Notes</button>
              <button type="button" class="btn btn-danger-outline btn-sm adm-del-cmp-btn" data-id="${c.id}" data-code="${escapeHtml(c.complaint_code)}">Delete</button>
            </div>
          </td>
        </tr>`
      )
      .join("");
  }

  // Inline status update
  cmpBody.addEventListener("change", async (e) => {
    const sel = e.target.closest(".adm-status-select");
    if (!sel) return;
    const id = sel.dataset.id;
    const newStatus = sel.value;
    try {
      const res = await api(`/api/complaints/${id}/status`, {
        method: "PATCH",
        body: { status: newStatus },
      });
      const idx = complaints.findIndex((c) => String(c.id) === String(id));
      if (idx !== -1) complaints[idx] = res.complaint;
      toast(res.message, "success");
      await refreshStats();
    } catch (err) {
      toast(err.message, "error");
      renderComplaintsTable();
    }
  });

  // Notes modal & delete complaint
  cmpBody.addEventListener("click", async (e) => {
    const editBtn = e.target.closest(".adm-edit-cmp-btn");
    if (editBtn) {
      const c = complaints.find((item) => String(item.id) === String(editBtn.dataset.id));
      if (!c) return;
      document.getElementById("cn_id").value = c.id;
      document.getElementById("cnCode").textContent = `${c.complaint_code} • ${c.created_at}`;
      document.getElementById("cn_status").value = c.status;
      document.getElementById("cn_remarks").value = c.admin_remarks || "";
      document.getElementById("cnSummary").innerHTML = `
        <div class="detail-item"><div class="detail-label">Resident</div><div class="detail-val">${escapeHtml(c.resident_name)}</div></div>
        <div class="detail-item"><div class="detail-label">Village / Ward</div><div class="detail-val">${escapeHtml(c.village_ward)}</div></div>
        <div class="detail-item full"><div class="detail-label">Issue &amp; Location</div><div class="detail-val">${escapeHtml(c.water_problem)} — ${escapeHtml(c.location)}</div></div>
        <div class="detail-item full"><div class="detail-label">Description</div><div class="detail-val" style="font-weight:500;">${escapeHtml(c.description)}</div></div>
      `;
      openModal("complaintNotesModal");
      return;
    }

    const delBtn = e.target.closest(".adm-del-cmp-btn");
    if (delBtn) {
      const ok = await confirmDialog({
        title: "Delete Complaint",
        message: `Permanently delete complaint ${delBtn.dataset.code}? This cannot be undone.`,
        okText: "Delete Complaint",
      });
      if (!ok) return;
      try {
        await api(`/api/complaints/${delBtn.dataset.id}`, { method: "DELETE" });
        complaints = complaints.filter((c) => String(c.id) !== String(delBtn.dataset.id));
        renderComplaintsTable();
        toast(`Complaint ${delBtn.dataset.code} deleted.`, "success");
        await refreshStats();
      } catch (err) {
        toast(err.message, "error");
      }
    }
  });

  document.getElementById("adminComplaintForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("cn_id").value;
    const status = document.getElementById("cn_status").value;
    const admin_remarks = document.getElementById("cn_remarks").value.trim();
    try {
      const res = await api(`/api/complaints/${id}/status`, {
        method: "PATCH",
        body: { status, admin_remarks },
      });
      const idx = complaints.findIndex((c) => String(c.id) === String(id));
      if (idx !== -1) complaints[idx] = res.complaint;
      renderComplaintsTable();
      closeModal("complaintNotesModal");
      toast(res.message, "success");
      await refreshStats();
    } catch (err) {
      toast(err.message, "error");
    }
  });

  cmpSearch.addEventListener("input", debounce(renderComplaintsTable, 120));
  cmpStatusFilter.addEventListener("change", renderComplaintsTable);

  // --- Water Quality Reports Table & CRUD ---
  const rptBody = document.getElementById("admReportsBody");
  const rptSearch = document.getElementById("admRptSearch");
  const rptStatusFilter = document.getElementById("admRptStatusFilter");

  function renderReportsTable() {
    const q = (rptSearch.value || "").trim().toLowerCase();
    const st = rptStatusFilter.value;
    const filtered = reports.filter((r) => {
      if (st !== "all" && r.status !== st) return false;
      if (q) {
        const hay = `${r.report_code} ${r.village_ward} ${r.location} ${r.water_source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      rptBody.innerHTML = `<tr><td colspan="8" class="empty-state">No matching water test records.</td></tr>`;
      return;
    }

    rptBody.innerHTML = filtered
      .map(
        (r) => `
        <tr data-id="${r.id}">
          <td><span class="code-badge">${escapeHtml(r.report_code)}</span></td>
          <td class="fw-bold" style="color:var(--slate-900);">${escapeHtml(r.village_ward)}</td>
          <td>
            <div>${escapeHtml(r.location)}</div>
            <div class="text-sm text-muted">${escapeHtml(r.water_source)}</div>
          </td>
          <td class="metric-chip">${escapeHtml(r.ph_value)}</td>
          <td class="metric-chip">${escapeHtml(r.tds_value)}</td>
          <td><span class="${badgeClass(r.status)}">${escapeHtml(r.status)}</span></td>
          <td>${escapeHtml(r.testing_date)}</td>
          <td>
            <div class="actions-cell">
              <button type="button" class="btn btn-outline btn-sm adm-edit-rpt-btn" data-id="${r.id}">Edit</button>
              <button type="button" class="btn btn-danger-outline btn-sm adm-del-rpt-btn" data-id="${r.id}" data-code="${escapeHtml(r.report_code)}">Delete</button>
            </div>
          </td>
        </tr>`
      )
      .join("");
  }

  function updateLiveStatusPreview() {
    const ph = document.getElementById("rpt_ph_value").value;
    const tds = document.getElementById("rpt_tds_value").value;
    const badge = document.getElementById("liveStatusBadge");
    if (ph === "" || tds === "") {
      badge.className = "badge badge-in-progress";
      badge.textContent = "Enter pH & TDS";
      return;
    }
    const calc = classifyWater(ph, tds);
    if (calc) {
      badge.className = badgeClass(calc);
      badge.textContent = calc;
      document.getElementById("rpt_status").value = calc;
    }
  }

  document.getElementById("rpt_ph_value").addEventListener("input", updateLiveStatusPreview);
  document.getElementById("rpt_tds_value").addEventListener("input", updateLiveStatusPreview);

  function openAddReportModal() {
    document.getElementById("reportModalTitle").textContent = "Add Water Quality Test Record";
    document.getElementById("rpt_id").value = "";
    document.getElementById("adminReportForm").reset();
    document.getElementById("rpt_testing_date").value = today;
    document.getElementById("rpt_tested_by").value = "District Water Testing Lab";
    updateLiveStatusPreview();
    openModal("reportFormModal");
  }

  document.getElementById("openAddReportBtn")?.addEventListener("click", openAddReportModal);
  document.getElementById("addReportBtnInline")?.addEventListener("click", openAddReportModal);

  rptBody.addEventListener("click", async (e) => {
    const editBtn = e.target.closest(".adm-edit-rpt-btn");
    if (editBtn) {
      const r = reports.find((item) => String(item.id) === String(editBtn.dataset.id));
      if (!r) return;
      document.getElementById("reportModalTitle").textContent = `Edit Report ${r.report_code}`;
      document.getElementById("rpt_id").value = r.id;
      document.getElementById("rpt_village_ward").value = r.village_ward;
      document.getElementById("rpt_water_source").value = r.water_source;
      document.getElementById("rpt_location").value = r.location;
      document.getElementById("rpt_ph_value").value = r.ph_value;
      document.getElementById("rpt_tds_value").value = r.tds_value;
      document.getElementById("rpt_turbidity").value = r.turbidity ?? "";
      document.getElementById("rpt_testing_date").value = r.testing_date;
      document.getElementById("rpt_status").value = r.status;
      document.getElementById("rpt_tested_by").value = r.tested_by || "";
      document.getElementById("rpt_remarks").value = r.remarks || "";
      updateLiveStatusPreview();
      document.getElementById("rpt_status").value = r.status;
      openModal("reportFormModal");
      return;
    }

    const delBtn = e.target.closest(".adm-del-rpt-btn");
    if (delBtn) {
      const ok = await confirmDialog({
        title: "Delete Water Test Record",
        message: `Delete water quality report ${delBtn.dataset.code}? This cannot be undone.`,
        okText: "Delete Record",
      });
      if (!ok) return;
      try {
        await api(`/api/reports/${delBtn.dataset.id}`, { method: "DELETE" });
        reports = reports.filter((r) => String(r.id) !== String(delBtn.dataset.id));
        renderReportsTable();
        toast(`Report ${delBtn.dataset.code} deleted.`, "success");
        await refreshStats();
      } catch (err) {
        toast(err.message, "error");
      }
    }
  });

  document.getElementById("adminReportForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("rpt_id").value;
    const payload = {
      village_ward: document.getElementById("rpt_village_ward").value.trim(),
      water_source: document.getElementById("rpt_water_source").value,
      location: document.getElementById("rpt_location").value.trim(),
      ph_value: document.getElementById("rpt_ph_value").value,
      tds_value: document.getElementById("rpt_tds_value").value,
      turbidity: document.getElementById("rpt_turbidity").value,
      testing_date: document.getElementById("rpt_testing_date").value,
      status: document.getElementById("rpt_status").value,
      tested_by: document.getElementById("rpt_tested_by").value.trim(),
      remarks: document.getElementById("rpt_remarks").value.trim(),
    };

    try {
      if (id) {
        const res = await api(`/api/reports/${id}`, { method: "PUT", body: payload });
        const idx = reports.findIndex((r) => String(r.id) === String(id));
        if (idx !== -1) reports[idx] = res.report;
        toast(res.message, "success");
      } else {
        const res = await api("/api/reports", { method: "POST", body: payload });
        reports.unshift(res.report);
        toast(res.message, "success");
      }
      renderReportsTable();
      closeModal("reportFormModal");
      await refreshStats();
    } catch (err) {
      toast(err.message, "error");
    }
  });

  rptSearch.addEventListener("input", debounce(renderReportsTable, 120));
  rptStatusFilter.addEventListener("change", renderReportsTable);

  // --- Villages Table & CRUD ---
  const vlgBody = document.getElementById("admVillagesBody");

  function renderVillagesTable() {
    if (!vlgBody) return;
    if (!villages.length) {
      vlgBody.innerHTML = `<tr><td colspan="7" class="empty-state">No villages configured yet.</td></tr>`;
      return;
    }
    vlgBody.innerHTML = villages
      .map(
        (v) => `
        <tr>
          <td><span class="ward-tag">${escapeHtml(v.ward_number)}</span></td>
          <td class="fw-bold" style="color:var(--slate-900);">${escapeHtml(v.name)}</td>
          <td>${Number(v.population || 0).toLocaleString()}</td>
          <td>${escapeHtml(v.primary_source)}</td>
          <td>
            <div>${escapeHtml(v.officer_name)}</div>
            <div class="text-sm text-muted">${escapeHtml(v.contact_number || "—")}</div>
          </td>
          <td>${v.test_count || 0} tests &bull; <strong>${v.open_complaints || 0}</strong> open</td>
          <td>
            <button type="button" class="btn btn-danger-outline btn-sm adm-del-vlg-btn" data-id="${v.id}" data-name="${escapeHtml(v.name)}">Delete</button>
          </td>
        </tr>`
      )
      .join("");
  }

  function openAddVillageModal() {
    document.getElementById("adminVillageForm").reset();
    openModal("villageFormModal");
  }

  document.getElementById("openAddVillageBtn")?.addEventListener("click", openAddVillageModal);
  document.getElementById("addVillageBtnInline")?.addEventListener("click", openAddVillageModal);

  document.getElementById("adminVillageForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById("vlg_name").value.trim(),
      ward_number: document.getElementById("vlg_ward_number").value.trim(),
      population: document.getElementById("vlg_population").value || 0,
      contact_number: document.getElementById("vlg_contact").value.trim(),
      officer_name: document.getElementById("vlg_officer").value.trim(),
      primary_source: document.getElementById("vlg_source").value.trim(),
      description: document.getElementById("vlg_desc").value.trim(),
    };
    try {
      const res = await api("/api/villages", { method: "POST", body: payload });
      toast(res.message, "success");
      closeModal("villageFormModal");
      await refreshStats();
    } catch (err) {
      toast(err.message, "error");
    }
  });

  vlgBody.addEventListener("click", async (e) => {
    const delBtn = e.target.closest(".adm-del-vlg-btn");
    if (!delBtn) return;
    const ok = await confirmDialog({
      title: "Delete Village / Ward",
      message: `Remove "${delBtn.dataset.name}" from the directory? Existing test/complaint records will be preserved.`,
      okText: "Delete",
    });
    if (!ok) return;
    try {
      await api(`/api/villages/${delBtn.dataset.id}`, { method: "DELETE" });
      toast("Village/ward removed.", "success");
      await refreshStats();
    } catch (err) {
      toast(err.message, "error");
    }
  });

  drawCharts();
  window.addEventListener("resize", debounce(drawCharts, 180));
});
