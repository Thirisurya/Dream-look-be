const mongoose = require('mongoose');

const orderSchema = mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            ref: 'User',
        },
        orderItems: [
            {
                name: { type: String, required: true },
                qty: { type: Number, required: true },
                image: { type: String, required: true },
                price: { type: Number, required: true },
                product: {
                    type: mongoose.Schema.Types.ObjectId,
                    required: true,
                    ref: 'Product',
                },
            }
        ],
        shippingAddress: {
            fullName: { type: String, required: true },
            phone: { type: String, required: true },
            addressLine1: { type: String, required: true },
            addressLine2: { type: String },
            city: { type: String, required: true },
            state: { type: String, required: true },
            postalCode: { type: String, required: true },
            country: { type: String, required: true },
        },
        paymentMethod: {
            type: String,
            required: true,
        },
        shippingMethod: {
            type: String,
            enum: ['Standard', 'Express', 'Same Day'],
            default: 'Standard'
        },
        deliveryTimeSlot: {
            type: String
        },
        paymentResult: {
            id: { type: String },
            status: { type: String },
            update_time: { type: String },
            email_address: { type: String },
            razorpay_order_id: { type: String },
            razorpay_payment_id: { type: String },
            razorpay_signature: { type: String },
        },
        pointsRedeemed: {
            type: Number,
            default: 0
        },
        discountPrice: {
            type: Number,
            default: 0.0
        },
        itemsPrice: {
            type: Number,
            required: true,
            default: 0.0,
        },
        taxPrice: {
            type: Number,
            required: true,
            default: 0.0,
        },
        shippingPrice: {
            type: Number,
            required: true,
            default: 0.0,
        },
        totalPrice: {
            type: Number,
            required: true,
            default: 0.0,
        },
        isPaid: {
            type: Boolean,
            required: true,
            default: false,
        },
        paidAt: {
            type: Date,
        },
        isDelivered: {
            type: Boolean,
            required: true,
            default: false,
        },
        deliveredAt: {
            type: Date,
        },
        currentStatus: {
            type: String,
            default: 'Placed'
        },
        trackingTimeline: [{
            status: {
                type: String,
                enum: ['Placed', 'Confirmed', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Return Requested', 'Return Approved', 'Return Rejected', 'Refunded', 'Returned', 'Cancelled'],
                required: true
            },
            location: { type: String, default: 'Warehouse' },
            description: { type: String },
            timestamp: { type: Date, default: Date.now }
        }],
        isReturned: { type: Boolean, default: false },
        returnReason: { type: String },
        returnStatus: {
            type: String,
            enum: ['Not Requested', 'Return Requested', 'Return Approved', 'Return Rejected', 'Refunded'],
            default: 'Not Requested'
        },
        estimatedDeliveryDate: {
            type: Date,
            default: function () {
                // Default to +5 days from creation
                return new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
            }
        },
        invoiceUrl: { type: String }
    },
    {
        timestamps: true,
    }
);

const Order = mongoose.model('Order', orderSchema);

module.exports = Order;
