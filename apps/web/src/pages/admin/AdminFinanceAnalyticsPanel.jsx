import { useState } from 'react';
import Button from '../../components/Button.jsx';
import { adminDashboardApi } from '../../lib/coreApi.js';

export function AdminFinanceAnalyticsPanel({ overview, financeSummary, setFinanceSummary }) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(false);

  const applyRange = async () => {
    setLoading(true);
    try {
      const res = await adminDashboardApi.financeSummary({
        ...(fromDate && { from: fromDate }),
        ...(toDate && { to: toDate }),
      });
      setFinanceSummary(res);
    } finally {
      setLoading(false);
    }
  };

  const exportCsv = () => {
    if (!overview) return;
    const rows = [
      ['Metric', 'Value'],
      ['Total Users', overview.userStatistics.totalUsers],
      ['Active Users', overview.userStatistics.activeUsers],
      ['Total Brokers', overview.providerStatistics.totalBrokers],
      ['Total Owners', overview.providerStatistics.totalOwners],
      ['Total Properties', overview.propertyStatistics.totalProperties],
      ['Active Listings', overview.propertyStatistics.activeListings],
      ['Gross Collections (INR)', financeSummary?.grossCollectionsInr ?? overview.businessStatistics.totalSuccessfulCollectionsInr],
      ['Refunds (INR)', financeSummary?.refundsInr ?? overview.businessStatistics.totalRefundedInr],
      ['Net Collections (INR)', financeSummary?.netCollectionsInr ?? 0],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uniihub-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="stack">
      <div className="card stack-tight">
        <div className="row-between">
          <div>
            <h2 style={{ margin: 0 }}>Revenue &amp; Financial Reports</h2>
            <small className="text-muted">
              Tracks UniiHub platform fees only (never property sale values).
            </small>
          </div>
          <Button size="sm" variant="outline" type="button" onClick={exportCsv}>
            Export CSV
          </Button>
        </div>

        <div className="row-actions" style={{ flexWrap: 'wrap' }}>
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
          <Button size="sm" type="button" disabled={loading} onClick={applyRange}>
            {loading ? 'Filtering…' : 'Apply Date Filter'}
          </Button>
        </div>

        {financeSummary && (
          <div className="stack-tight">
            <div className="specs-strip">
              <div className="spec-cell">
                <span>Gross Collections</span>
                <strong>₹{financeSummary.grossCollectionsInr.toLocaleString('en-IN')}</strong>
              </div>
              <div className="spec-cell">
                <span>Refunds</span>
                <strong>₹{financeSummary.refundsInr.toLocaleString('en-IN')}</strong>
              </div>
              <div className="spec-cell">
                <span>Net Collections</span>
                <strong>₹{financeSummary.netCollectionsInr.toLocaleString('en-IN')}</strong>
              </div>
            </div>

            {financeSummary.bySource?.length > 0 && (
              <div className="table-wrap">
                <table className="table responsive-table">
                  <thead>
                    <tr>
                      <th>Revenue Source</th>
                      <th>Orders</th>
                      <th>Gross (₹)</th>
                      <th>Refunded (₹)</th>
                      <th>Net (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {financeSummary.bySource.map((s) => (
                      <tr key={s.purpose}>
                        <td data-label="Source">{s.purpose}</td>
                        <td data-label="Orders">{s.count}</td>
                        <td data-label="Gross">₹{s.grossInr.toLocaleString('en-IN')}</td>
                        <td data-label="Refunded">₹{s.refundedInr.toLocaleString('en-IN')}</td>
                        <td data-label="Net">₹{s.netInr.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
