/* Home Dashboard Interactive Charts */
document.addEventListener("DOMContentLoaded", () => {
  const stats = window.HOME_STATS;
  if (!stats || !window.AquaCharts) return;

  function drawHomeCharts() {
    AquaCharts.renderDonut(
      "homeStatusDonut",
      [
        { label: "Safe", value: stats.safe_tests || 0, color: "#059669" },
        { label: "Moderate", value: stats.moderate_tests || 0, color: "#d97706" },
        { label: "Unsafe", value: stats.unsafe_tests || 0, color: "#dc2626" },
      ],
      {
        centerValue: `${stats.safe_rate || 0}%`,
        centerLabel: "SAFE",
        legendId: "homeStatusLegend",
      }
    );

    AquaCharts.renderPhTrend("homePhTrend", stats.trend_data || []);

    AquaCharts.renderDonut(
      "homeComplaintDonut",
      [
        { label: "Pending", value: stats.pending_complaints || 0, color: "#d97706" },
        { label: "In Progress", value: stats.in_progress_complaints || 0, color: "#0284c7" },
        { label: "Resolved", value: stats.resolved_complaints || 0, color: "#059669" },
      ],
      {
        centerValue: String(stats.total_complaints || 0),
        centerLabel: "TOTAL",
        legendId: "homeComplaintLegend",
      }
    );
  }

  drawHomeCharts();
  window.addEventListener("resize", AquaApp.debounce(drawHomeCharts, 180));
});
