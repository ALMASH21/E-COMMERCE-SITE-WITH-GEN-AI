import { apiRequest } from "./api.js";

let scriptPromise = null;

export function loadRazorpayScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay Checkout is only available in the browser."));
  }
  if (window.Razorpay) return Promise.resolve(true);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        scriptPromise = null;
        script.remove();
        reject(new Error("Unable to load Razorpay Checkout. Check your connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

// Opens Razorpay Checkout for an order, verifies the payment on the backend,
// and resolves with the paid order. Rejects with error.cancelled === true when
// the customer closes the modal without paying.
export async function payForOrder(order, user) {
  const { keyId, razorpayOrder } = await apiRequest("/payments/razorpay/order", {
    method: "POST",
    body: JSON.stringify({ orderId: order._id }),
  });
  await loadRazorpayScript();
  if (!window.Razorpay) {
    throw new Error("Razorpay Checkout could not be loaded. Please try again.");
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let verifying = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      callback(value);
    };

    const checkout = new window.Razorpay({
      key: keyId,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency || "INR",
      name: "FasGifts",
      description: `Order ${order.orderNumber}`,
      order_id: razorpayOrder.id,
      prefill: {
        name: order.shippingAddress?.fullname || user?.fullname || "",
        email: order.shippingAddress?.email || user?.email || "",
        contact: user?.phoneNo || "",
      },
      notes: { orderId: order._id, orderNumber: order.orderNumber },
      theme: { color: "#557e78" },
      handler: async (response) => {
        verifying = true;
        try {
          const { order: paidOrder } = await apiRequest("/payments/razorpay/verify", {
            method: "POST",
            body: JSON.stringify({
              orderId: order._id,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            }),
          });
          finish(resolve, paidOrder);
        } catch (error) {
          finish(reject, error);
        }
      },
      modal: {
        ondismiss: () => {
          if (settled || verifying) return;
          const error = new Error("Payment was cancelled before completion.");
          error.cancelled = true;
          finish(reject, error);
        },
      },
    });

    checkout.on("payment.failed", (response) => {
      if (settled) return;
      const error = new Error(response?.error?.description || "Payment failed. Please try again.");
      error.failed = true;
      finish(reject, error);
    });

    checkout.open();
  });
}
