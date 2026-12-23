/* Water Quality Reports Page (search, filter, detail modal, charts) */
document.addEventListener("DOMContentLoaded", () => {
  const { escapeHtml, badgeClass, debounce, openModal } = window.AquaApp;
  const allReports = window.REPORTS_DATA || [];
  const stats = window.REPORTS_STATS || {};

  const searchInput = document.getElementById("rptSearch");
  const villageSelect = document.getElementById("rptVillageFilter");
  const statusSelect = document.getElementById("rptStatusFilter");
  const sourceSelect = document.getElementById("rptSourceFilter");
  const resetBtn = document.getElementById("rptResetBtn");
  const tbody = document.getElementById("reportsTableBody");
  const countLabel = document.getElementById("rptCountLabel");
  const exportBtn = document.getElementById("exportReportsBtn");

  // Apply ?village= query param if navigating from Home village cards
  const params = new URLSearchParams(window.location.search);
  if (params.get("village") && villageSelect) {
    villageSelect.value = params.get("village");
  }

  function drawCharts() {
    if (!window.AquaCharts) return;
    const villageItems = (stats.villages || [])
      .filter((v) => v.test_count > 0)
      .map((v) => {
        const tds = Number(v.avg_tds || 0);
        return {
          label: v.ward_number || v.name,
          fullLabel: v.name,
          value: tds,
          color: tds > 1000 ? "#dc2626" : tds > 500 ? "#d97706" : "#059669",
          colorEnd: tds > 1000 ? "#f87171" : tds > 500 ? "#fbbf24" : "#34d399",
          extra: `Avg pH: ${v.avg_ph ?? "—"} | ${v.test_count} test(s)`,
        };
      });

    AquaCharts.renderBar("reportsTdsBar", villageItems, {
      unit: "mg/L",
      emptyText: "No village TDS data yet",
    });

    AquaCharts.renderDonut(
      "reportsStatusDonut",
      [
        { label: "Safe", value: stats.safe_tests || 0, color: "#059669" },
        { label: "Moderate", value: stats.moderate_tests || 0, color: "#d97706" },
        { label: "Unsafe", value: stats.unsafe_tests || 0, color: "#dc2626" },
      ],
      {
        centerValue: String(stats.total_tests || 0),
        centerLabel: "TESTS",
        legendId: "reportsStatusLegend",
      }
    );
  }

  function renderTable() {
    const q = (searchInput.value || "").trim().toLowerCase();
    const v = villageSelect.value;
    const st = statusSelect.value;
    const src = sourceSelect.value;

    const filtered = allReports.filter((r) => {
      if (v !== "all" && r.village_ward !== v) return false;
      if (st !== "all" && r.status !== st) return false;
      if (src !== "all" && r.water_source !== src) return false;
      if (q) {
        const hay = `${r.report_code} ${r.village_ward} ${r.location} ${r.water_source} ${r.tested_by || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (exportBtn) {
      exportBtn.href = `/api/reports/export?village=${encodeURIComponent(v)}&status=${encodeURIComponent(st)}`;
    }

    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="empty-state">
            <h4>No matching water reports</h4>
            <p>Try adjusting your search keyword or clearing active filters.</p>
          </td>
        </tr>`;
    } else {
      tbody.innerHTML = filtered
        .map((r) => {
          const phCls = r.ph_value < 6 || r.ph_value > 9 ? "metric-bad" : r.ph_value < 6.5 || r.ph_value > 8.5 ? "metric-warn" : "";
          const tdsCls = r.tds_value > 1000 ? "metric-bad" : r.tds_value > 500 ? "metric-warn" : "";
          return `
            <tr>
              <td><span class="code-badge">${escapeHtml(r.report_code)}</span></td>
              <td class="fw-bold" style="color:var(--slate-900);">${escapeHtml(r.village_ward)}</td>
              <td>
                <div>${escapeHtml(r.location)}</div>
                <div class="text-sm text-muted">${escapeHtml(r.water_source)}</div>
              </td>
              <td><span class="metric-chip ${phCls}">${escapeHtml(r.ph_value)}</span></td>
              <td><span class="metric-chip ${tdsCls}">${escapeHtml(r.tds_value)} mg/L</span></td>
              <td><span class="${badgeClass(r.status)}">${escapeHtml(r.status)}</span></td>
              <td>${escapeHtml(r.testing_date)}</td>
              <td><button type="button" class="btn btn-outline btn-sm view-report-btn" data-id="${r.id}">View</button></td>
            </tr>`;
        })
        .join("");
    }

    countLabel.textContent = `Showing ${filtered.length} of ${allReports.length} record(s)`;
  }

  function showReportDetail(reportId) {
    const r = allReports.find((item) => String(item.id) === String(reportId));
    if (!r) return;

    document.getElementById("rdTitle").textContent = r.village_ward;
    document.getElementById("rdCode").textContent = `${r.report_code} • Tested on ${r.testing_date}`;

    const phPct = Math.max(2, Math.min(98, (Number(r.ph_value) / 14) * 100));
    const tdsPct = Math.max(2, Math.min(98, (Number(r.tds_value) / 1500) * 100));

    document.getElementById("rdBody").innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
        <span class="text-sm fw-bold text-muted">Overall Quality Status</span>
        <span class="${badgeClass(r.status)}" style="font-size:0.85rem; padding:6px 14px;">${escapeHtml(r.status)}</span>
      </div>
      <div class="detail-grid">
        <div class="detail-item">
          <div class="detail-label">Location</div>
          <div class="detail-val">${escapeHtml(r.location)}</div>
        </div>
        <div class="detail-item">
          <div class="detail-label">Water Source</div>
          <div class="detail-val">${escapeHtml(r.water_source)}</div>
        </div>
        <div class="detail-item">
          <div class="detail-label">pH Value</div>
          <div class="detail-val">${escapeHtml(r.ph_value)} <small class="text-muted">(Safe: 6.5–8.5)</small></div>
        </div>
        <div class="detail-item">
          <div class="detail-label">TDS Level</div>
          <div class="detail-val">${escapeHtml(r.tds_value)} mg/L <small class="text-muted">(Safe: &le;500)</small></div>
        </div>
        <div class="detail-item">
          <div class="detail-label">Turbidity</div>
          <div class="detail-val">${r.turbidity !== null && r.turbidity !== "" ? escapeHtml(r.turbidity) + " NTU" : "Not recorded"}</div>
        </div>
        <div class="detail-item">
          <div class="detail-label">Tested By</div>
          <div class="detail-val">${escapeHtml(r.tested_by || "District Lab")}</div>
        </div>
        <div class="detail-item full">
          <div class="detail-label">Lab Remarks</div>
          <div class="detail-val" style="font-weight:500;">${escapeHtml(r.remarks || "No additional remarks provided.")}</div>
        </div>
      </div>

      <div class="gauge-block">
        <div class="gauge-head"><span>pH Scale Position (0 – 14)</span><span>${escapeHtml(r.ph_value)}</span></div>
        <div class="gauge-bar"><div class="gauge-marker" style="left:${phPct}%;"></div></div>
      </div>
      <div class="gauge-block">
        <div class="gauge-head"><span>TDS Concentration (0 – 1500+ mg/L)</span><span>${escapeHtml(r.tds_value)} mg/L</span></div>
        <div class="gauge-bar tds-bar"><div class="gauge-marker" style="left:${tdsPct}%;"></div></div>
      </div>
    `;
    openModal("reportDetailModal");
  }

  tbody.addEventListener("click", (e) => {
    const btn = e.target.closest(".view-report-btn");
    if (btn) showReportDetail(btn.dataset.id);
  });

  searchInput.addEventListener("input", debounce(renderTable, 120));
  villageSelect.addEventListener("change", renderTable);
  statusSelect.addEventListener("change", renderTable);
  sourceSelect.addEventListener("change", renderTable);

  resetBtn.addEventListener("click", () => {
    searchInput.value = "";
    villageSelect.value = "all";
    statusSelect.value = "all";
    sourceSelect.value = "all";
    renderTable();
  });

  renderTable();
  drawCharts();
  window.addEventListener("resize", debounce(drawCharts, 180));
});
