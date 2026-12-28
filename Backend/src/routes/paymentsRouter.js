const express = require("express");
const { body } = require("express-validator");
const orderModel = require("../models/order-model");
const { authUser } = require("../middlewares/isLoggedIn");
const validateRequest = require("../middlewares/validateRequest");
const razorpayService = require("../services/razorpay.service");

const router = express.Router();

router.get("/razorpay/config", (req, res) => {
    return res.status(200).json({ enabled: razorpayService.isConfigured(), currency: "INR" });
});

// Create (or reuse) a Razorpay order for an existing customer order.
// The payable amount always comes from the stored order, never from the client.
router.post(
    "/razorpay/order",
    authUser,
    body("orderId").isMongoId().withMessage("Invalid order id."),
    validateRequest,
    async (req, res, next) => {
        try {
            if (req.user.role !== "customer") {
                return res.status(403).json({ message: "Only customer accounts can pay for orders." });
            }
            if (!razorpayService.isConfigured()) {
                return res.status(503).json({ message: "Online payments are not configured yet." });
            }

            const order = await orderModel.findOne({ _id: req.body.orderId, customer: req.user._id });
            if (!order) {
                return res.status(404).json({ message: "Order not found." });
            }
            if (order.status === "Cancelled") {
                return res.status(409).json({ message: "This order was cancelled and cannot be paid." });
            }
            if (order.paymentStatus === "Paid") {
                return res.status(409).json({ message: "This order has already been paid." });
            }

            const amount = razorpayService.amountToPaise(order.total);
            if (!amount) {
                return res.status(400).json({ message: "This order has an invalid payable amount." });
            }

            if (!order.razorpayOrderId || order.razorpayAmount !== amount) {
                const created = await razorpayService.createOrder({
                    amountInPaise: amount,
                    receipt: order.orderNumber.slice(0, 40),
                    notes: {
                        orderId: order._id.toString(),
                        orderNumber: order.orderNumber,
                        customerId: req.user._id.toString(),
                    },
                });
                order.razorpayOrderId = created.id;
                order.razorpayAmount = Number(created.amount);
                await order.save();
            }

            return res.status(200).json({
                keyId: razorpayService.getKeyId(),
                razorpayOrder: {
                    id: order.razorpayOrderId,
                    amount: order.razorpayAmount,
                    currency: "INR",
                },
                order: {
                    id: order._id,
                    orderNumber: order.orderNumber,
                    total: order.total,
                    paymentStatus: order.paymentStatus,
                },
            });
        } catch (error) {
            // Razorpay SDK errors for bad credentials/requests should not leak internals.
            if (error?.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
                console.error("[razorpay] Could not create order:", error?.error?.description || error.message);
                return res.status(502).json({ message: "Unable to start payment with Razorpay. Please try again." });
            }
            return next(error);
        }
    }
);

// Verify the checkout callback signature and mark the order as paid.
router.post(
    "/razorpay/verify",
    authUser,
    body("orderId").isMongoId().withMessage("Invalid order id."),
    body("razorpayOrderId").isString().trim().notEmpty().isLength({ max: 120 }),
    body("razorpayPaymentId").isString().trim().notEmpty().isLength({ max: 120 }),
    body("razorpaySignature").isString().trim().notEmpty().isLength({ max: 256 }),
    validateRequest,
    async (req, res, next) => {
        try {
            if (req.user.role !== "customer") {
                return res.status(403).json({ message: "Only customer accounts can verify order payments." });
            }
            if (!razorpayService.isConfigured()) {
                return res.status(503).json({ message: "Online payments are not configured yet." });
            }

            const order = await orderModel.findOne({ _id: req.body.orderId, customer: req.user._id });
            if (!order) {
                return res.status(404).json({ message: "Order not found." });
            }
            if (order.paymentStatus === "Paid") {
                if (order.razorpayPaymentId && order.razorpayPaymentId !== req.body.razorpayPaymentId) {
                    return res.status(409).json({ message: "This order has already been paid." });
                }
                return res.status(200).json({ order });
            }
            if (!order.razorpayOrderId || order.razorpayOrderId !== req.body.razorpayOrderId) {
                return res.status(400).json({ message: "Payment does not match this order." });
            }

            const valid = razorpayService.verifyPaymentSignature({
                razorpayOrderId: req.body.razorpayOrderId,
                razorpayPaymentId: req.body.razorpayPaymentId,
                razorpaySignature: req.body.razorpaySignature,
            });
            if (!valid) {
                return res.status(400).json({ message: "Payment signature verification failed." });
            }

            const paidOrder = await orderModel.findOneAndUpdate(
                { _id: order._id, paymentStatus: { $ne: "Paid" } },
                {
                    $set: {
                        paymentStatus: "Paid",
                        paymentMethod: "Razorpay",
                        razorpayPaymentId: req.body.razorpayPaymentId,
                        paidAt: new Date(),
                    },
                },
                { new: true }
            );
            if (!paidOrder) {
                const latest = await orderModel.findById(order._id);
                return res.status(200).json({ order: latest });
            }
            return res.status(200).json({ order: paidOrder });
        } catch (error) {
            return next(error);
        }
    }
);

module.exports = router;
