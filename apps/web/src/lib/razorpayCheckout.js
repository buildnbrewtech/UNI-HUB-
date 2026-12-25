import { paymentsApi } from './coreApi.js';

let checkoutScriptPromise = null;

function loadRazorpayScript() {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }
  if (!checkoutScriptPromise) {
    checkoutScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(window.Razorpay);
      script.onerror = () => {
        checkoutScriptPromise = null;
        reject(new Error('Could not load Razorpay Checkout script'));
      };
      document.body.appendChild(script);
    });
  }
  return checkoutScriptPromise;
}

/**
 * Runs Razorpay Checkout (when real test/live keys are configured)
 * or local non-production dev simulation when keys are unset, then verifies on the server.
 */
export async function launchCheckoutAndVerify({ orderResponse, user, description }) {
  const { checkout } = orderResponse;

  if (checkout.providerMode === 'dev_simulator') {
    const simCreds = await paymentsApi.devSimulate(checkout.razorpayOrderId);
    return paymentsApi.verifyCheckout(simCreds);
  }

  const RazorpayCtor = await loadRazorpayScript();
  const rzpResponse = await new Promise((resolve, reject) => {
    const instance = new RazorpayCtor({
      key: checkout.keyId,
      amount: checkout.amountPaise,
      currency: checkout.currency,
      name: 'UniiHub',
      description,
      order_id: checkout.razorpayOrderId,
      prefill: {
        name: user?.name || '',
        email: user?.email || '',
        contact: user?.phone ? `+91${user.phone}` : '',
      },
      handler: (response) => resolve(response),
      modal: {
        ondismiss: () => reject(new Error('Payment checkout was cancelled')),
      },
    });
    instance.on('payment.failed', (resp) => {
      reject(new Error(resp?.error?.description || 'Payment failed in Razorpay Checkout'));
    });
    instance.open();
  });

  return paymentsApi.verifyCheckout({
    razorpayOrderId: rzpResponse.razorpay_order_id,
    razorpayPaymentId: rzpResponse.razorpay_payment_id,
    razorpaySignature: rzpResponse.razorpay_signature,
  });
}
