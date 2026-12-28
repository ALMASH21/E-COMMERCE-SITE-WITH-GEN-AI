const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema({
    product: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "product",
        required: true,
    },
    name: { type: String, required: true },
    category: { type: String, default: "Accessories" },
    image: String,
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
}, { _id: false });

const orderSchema = new mongoose.Schema({
    orderNumber: { type: String, unique: true },
    customer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
        required: true,
        index: true,
    },
    items: { type: [orderItemSchema], required: true },
    shippingAddress: {
        fullname: { type: String, required: true },
        email: { type: String, required: true },
        street: { type: String, required: true },
        city: { type: String, required: true },
        country: { type: String, required: true },
        postalCode: { type: String, required: true },
    },
    shippingMethod: { type: String, enum: ["standard", "express"], default: "standard" },
    shippingCarrier: { type: String, trim: true, maxlength: 80 },
    trackingNumber: { type: String, trim: true, maxlength: 120 },
    trackingUrl: { type: String, trim: true, maxlength: 2048 },
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    shipping: { type: Number, default: 0, min: 0 },
    tax: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    paymentStatus: {
        type: String,
        enum: ["Pending", "Paid", "Failed", "Refunded"],
        default: "Pending",
        index: true,
    },
    paymentMethod: { type: String, trim: true, maxlength: 40 },
    razorpayOrderId: { type: String, trim: true, maxlength: 120 },
    razorpayAmount: { type: Number, min: 0 },
    razorpayPaymentId: { type: String, trim: true, maxlength: 120 },
    paidAt: { type: Date },
    status: {
        type: String,
        enum: ["Processing", "Shipped", "Delivered", "Cancelled"],
        default: "Processing",
    },
}, { timestamps: true, optimisticConcurrency: true });

orderSchema.pre("validate", function () {
    if (!this.orderNumber) {
        this.orderNumber = `FG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    }
});

module.exports = mongoose.model("order", orderSchema);
