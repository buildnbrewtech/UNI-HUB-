import { useCallback, useEffect, useState } from 'react';
import { paymentsApi } from '../lib/coreApi.js';
import Button from './Button.jsx';
import EmptyState from './EmptyState.jsx';
import ErrorMessage from './ErrorMessage.jsx';
import Loader from './Loader.jsx';

export default function PaymentHistoryPanel() {
  const [orders, setOrders] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setError(null);
    paymentsApi.listMine().then(setOrders).catch(setError);
  }, []);

  useEffect(load, [load]);

  const openReceipt = async (orderId) => {
    setError(null);
    try {
      const data = await paymentsApi.getReceipt(orderId);
      setReceipt(data);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="stack">
      <ErrorMessage error={error} />
      {!orders && !error && <Loader text="Loading payment history…" />}

      {receipt && (
        <div className="card stack-tight receipt-card">
          <div className="row-between">
            <h3>Payment Receipt — {receipt.receiptNumber}</h3>
            <div className="row-actions">
              <Button variant="outline" size="sm" type="button" onClick={() => window.print()}>
                Print receipt
              </Button>
              <Button variant="outline" size="sm" type="button" onClick={() => setReceipt(null)}>
                Close
              </Button>
            </div>
          </div>
          <p className="text-muted">
            Issued: {new Date(receipt.issuedAt).toLocaleString()} · Payer: {receipt.payer.name} (
            {receipt.payer.email})
          </p>
          <p>
            <strong>Item:</strong> {receipt.description}
          </p>
          <p>
            <strong>Base:</strong> ₹{receipt.baseInr.toFixed(2)} ·{' '}
            <strong>GST ({receipt.gstRatePercent}%):</strong> ₹{receipt.gstInr.toFixed(2)} ·{' '}
            <strong>Total Paid:</strong> ₹{receipt.totalInr.toFixed(2)}
          </p>
          <small className="text-muted">
            Razorpay Order: <code>{receipt.razorpayOrderId}</code> · Payment:{' '}
            <code>{receipt.razorpayPaymentId}</code> · Status: <strong>{receipt.status}</strong>
          </small>
          {receipt.refundStatus !== 'none' && (
            <div className="alert alert-info">
              Refund status: <strong>{receipt.refundStatus}</strong>
              {receipt.refundedInr > 0 && ` (₹${receipt.refundedInr.toFixed(2)} refunded)`}
              {receipt.refundReason && ` — ${receipt.refundReason}`}
            </div>
          )}
        </div>
      )}

      {orders?.length === 0 && (
        <EmptyState
          title="No payments yet"
          description="Your contact unlocks and Premium plan receipts will appear here."
        />
      )}

      {orders?.length > 0 && (
        <div className="table-wrap">
          <table className="table responsive-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Item</th>
                <th>Amount (INR)</th>
                <th>Status</th>
                <th>Refund</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td data-label="Date">{new Date(o.createdAt).toLocaleDateString()}</td>
                  <td data-label="Item">{o.targetTitle || o.purpose.replace(/_/g, ' ')}</td>
                  <td data-label="Amount">
                    <strong>₹{o.totalInr.toFixed(2)}</strong>
                    {o.gstRatePercent > 0 && (
                      <small className="text-muted"> (incl. {o.gstRatePercent}% GST)</small>
                    )}
                  </td>
                  <td data-label="Status">
                    <span
                      className={`badge ${
                        o.status === 'captured'
                          ? 'badge-approved'
                          : o.status === 'failed'
                            ? 'badge-rejected'
                            : 'badge-draft'
                      }`}
                    >
                      {o.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td data-label="Refund">
                    {o.refundStatus === 'flagged' ? (
                      <span className="badge badge-pending">Refund Flagged</span>
                    ) : o.refundStatus === 'refunded' ? (
                      <span className="badge badge-draft">Refunded</span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Receipt">
                    {o.paidAt ? (
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        onClick={() => openReceipt(o.id)}
                      >
                        {o.receiptNumber || 'View receipt'}
                      </Button>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
