const asyncHandler = require('express-async-handler');
const Order = require('../models/Order.js');

const sendEmail = require('../utils/sendEmail.js');

const Razorpay = require('razorpay');
const crypto = require('crypto');

// @desc    Create new order
// @route   POST /api/orders
// @access  Private
const addOrderItems = asyncHandler(async (req, res) => {
    const {
        orderItems,
        shippingAddress,
        shippingMethod,
        paymentMethod,
        estimatedDeliveryDate,
        itemsPrice,
        taxPrice,
        shippingPrice,
        totalPrice,
        pointsRedeemed,
        discountPrice,
    } = req.body;

    if (orderItems && orderItems.length === 0) {
        res.status(400);
        throw new Error('No order items');
        return;
    } else {
        const order = new Order({
            orderItems,
            user: req.user._id,
            shippingAddress,
            shippingMethod,
            paymentMethod,
            estimatedDeliveryDate,
            itemsPrice,
            taxPrice,
            shippingPrice,
            totalPrice,
            pointsRedeemed,
            discountPrice,
            currentStatus: 'Placed',
            trackingTimeline: [{
                status: 'Placed',
                description: 'Your order has been received successfully by our system.',
                location: 'Website'
            }]
        });

        // Update Stock
        for (const item of orderItems) {
            const product = await require('../models/Product.js').findById(item.product);
            if (product) {
                product.countInStock = product.countInStock - item.qty;
                await product.save();
            }
        }

        const createdOrder = await order.save();

        //! Send Confirmation Email
        try {
            await sendEmail({
                email: req.user.email,
                subject: `Order Confirmation - Order #${createdOrder._id}`,
                message: `Thank you for your order! Your order ID is ${createdOrder._id}. Total Amount: $${totalPrice}`,
            });
        } catch (error) {
            console.error('Email send failure:', error);
            // Don't fail the order if email fails
        }

        res.status(201).json(createdOrder);
    }
});

// @desc    Get order by ID
// @route   GET /api/orders/:id
// @access  Private
const getOrderById = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id).populate(
        'user',
        'name email'
    );

    if (order) {
        res.json(order);
    } else {
        res.status(404);
        throw new Error('Order not found');
    }
});

// @desc    Update order to paid
// @route   PUT /api/orders/:id/pay
// @access  Private
const updateOrderToPaid = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);

    if (order) {
        order.isPaid = true;
        order.paidAt = Date.now();
        order.paymentResult = {
            id: req.body.id,
            status: req.body.status,
            update_time: req.body.update_time,
            email_address: req.body.email_address,
        };

        if (order.pointsRedeemed > 0) {
            const user = await require('../models/User.js').findById(order.user);
            if (user && user.rewardPoints >= order.pointsRedeemed) {
                user.rewardPoints -= order.pointsRedeemed;
                await user.save();
            }
        }

        const updatedOrder = await order.save();

        res.json(updatedOrder);
    } else {
        res.status(404);
        throw new Error('Order not found');
    }
});

// @desc    Update order to delivered (Legacy backwards-compat check)
// @route   PUT /api/orders/:id/deliver
// @access  Private/Admin
const updateOrderToDelivered = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);

    if (order) {
        order.isDelivered = true;
        order.deliveredAt = Date.now();
        order.currentStatus = 'Delivered';

        // Push delivery logic if they bypassed progressive status updater
        if (!order.trackingTimeline.find(t => t.status === 'Delivered')) {
            order.trackingTimeline.push({
                status: 'Delivered',
                description: 'Package has been delivered to your address.',
                location: order.shippingAddress.city || 'Destination'
            });
        }

        const updatedOrder = await order.save();

        res.json(updatedOrder);
    } else {
        res.status(404);
        throw new Error('Order not found');
    }
});

// @desc    Update order tracking status progression
// @route   PUT /api/orders/:id/status
// @access  Private/Admin
const updateOrderStatus = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    const { status, description, location } = req.body;

    if (order) {
        order.currentStatus = status;

        // Ensure no duplicate status updates (Idempotency)
        const exists = order.trackingTimeline.find((t) => t.status === status);

        if (!exists) {
            order.trackingTimeline.push({
                status,
                description: description || `Order is now ${status}`,
                location: location || 'Processing Center',
                timestamp: Date.now()
            });

            if (status === 'Delivered') {
                order.isDelivered = true;
                order.deliveredAt = Date.now();
            }

            const updatedOrder = await order.save();
            res.json(updatedOrder);
        } else {
            res.status(400);
            throw new Error(`Order is already marked as ${status}`);
        }
    } else {
        res.status(404);
        throw new Error('Order not found');
    }
});

// @desc    Check if user has purchased a specific product
// @route   GET /api/orders/check-purchase/:productId
// @access  Private
const checkProductPurchase = asyncHandler(async (req, res) => {
    const hasPurchased = await Order.findOne({
        user: req.user._id,
        isPaid: true,
        'orderItems.product': req.params.productId,
    });

    res.json({ hasPurchased: !!hasPurchased });
});

// @desc    Get logged in user orders
// @route   GET /api/orders/myorders
// @access  Private
const getMyOrders = asyncHandler(async (req, res) => {
    const orders = await Order.find({ user: req.user._id });
    res.json(orders);
});

// @desc    Get all orders
// @route   GET /api/orders
// @access  Private/Admin
const getOrders = asyncHandler(async (req, res) => {
    const orders = await Order.find({}).populate('user', 'id name');
    res.json(orders);
});

// @desc    Get order statistics for dashboard
// @route   GET /api/orders/stats
// @access  Private/Admin
const getOrderStats = asyncHandler(async (req, res) => {
    const User = require('../models/User');
    const Product = require('../models/Product');

    const usersCount = await User.countDocuments();
    const productsCount = await Product.countDocuments();
    const totalOrders = await Order.countDocuments();

    // Low stock alert (less than or equal to 5 items)
    const lowStockProducts = await Product.find({ countInStock: { $lte: 5 } })
        .select('name countInStock image price')
        .limit(5);

    // 1. Calculate Monthly Revenue Grouping
    const monthlySalesAggr = await Order.aggregate([
        { $match: { isPaid: true } },
        {
            $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } },
                totalSales: { $sum: "$totalPrice" },
                ordersCount: { $sum: 1 }
            }
        },
        { $sort: { "_id": 1 } }
    ]);

    // 2. Calculate Daily Revenue Grouping (Last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const dailySalesAggr = await Order.aggregate([
        { $match: { isPaid: true, paidAt: { $gte: thirtyDaysAgo } } },
        {
            $group: {
                _id: { $dateToString: { format: "%Y-%m-%d", date: "$paidAt" } },
                totalSales: { $sum: "$totalPrice" },
                ordersCount: { $sum: 1 }
            }
        },
        { $sort: { "_id": 1 } }
    ]);

    // 3. Status Counts
    const paidOrders = await Order.countDocuments({ isPaid: true });
    const deliveredOrders = await Order.countDocuments({ isDelivered: true });
    const orderStatuses = {
        paid: paidOrders,
        notPaid: totalOrders - paidOrders,
        delivered: deliveredOrders,
        notDelivered: totalOrders - deliveredOrders
    };

    // Calculate total sales globally
    const totalSalesAggr = await Order.aggregate([
        { $match: { isPaid: true } },
        { $group: { _id: null, totalSales: { $sum: "$totalPrice" } } }
    ]);
    const totalSales = totalSalesAggr.length > 0 ? totalSalesAggr[0].totalSales : 0;

    // 4. Best Sellers Aggregation
    const bestSellersAggr = await Order.aggregate([
        { $match: { isPaid: true } },
        { $unwind: "$orderItems" },
        {
            $group: {
                _id: "$orderItems.product",
                name: { $first: "$orderItems.name" },
                image: { $first: "$orderItems.image" },
                qty: { $sum: "$orderItems.qty" },
                revenue: { $sum: { $multiply: ["$orderItems.qty", "$orderItems.price"] } }
            }
        },
        { $sort: { qty: -1 } },
        { $limit: 5 }
    ]);

    // 5. Category Performance
    const categoryAggr = await Order.aggregate([
        { $match: { isPaid: true } },
        { $unwind: "$orderItems" },
        { $lookup: { from: 'products', localField: 'orderItems.product', foreignField: '_id', as: 'productInfo' } },
        { $unwind: "$productInfo" },
        {
            $group: {
                _id: "$productInfo.category",
                qtySold: { $sum: "$orderItems.qty" },
                revenue: { $sum: { $multiply: ["$orderItems.qty", "$orderItems.price"] } }
            }
        },
        { $sort: { revenue: -1 } }
    ]);

    res.json({
        totalSales,
        totalOrders,
        usersCount,
        productsCount,
        lowStockProducts,
        monthlySales: monthlySalesAggr,
        dailySales: dailySalesAggr,
        orderStatuses,
        bestSellers: bestSellersAggr,
        categoryPerformance: categoryAggr
    });
});



// @desc    Download Order Invoice PDF
// @route   GET /api/orders/:id/invoice
// @access  Private
const downloadInvoice = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id).populate('user', 'name email');

    // Security check: Only original user or admin can download
    if (order.user._id.toString() !== req.user._id.toString() && !req.user.isAdmin) {
        res.status(401);
        throw new Error('Not authorized');
    }

    // Use PDFKit to draw the document, stream directly to response `res`
    const PDFDocument = require('pdfkit');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice-${order._id}.pdf"`);

    const doc = new PDFDocument({ margin: 50 });
    doc.pipe(res);

    // Header
    doc.fontSize(20).fillColor('#1e3a8a').text('Dream Look Smart Hub', { align: 'center' });
    doc.fontSize(10).fillColor('#64748b').text('Premium Mens Fashion E-Commerce', { align: 'center' });
    doc.moveDown();

    // Invoice details
    doc.fontSize(14).fillColor('#000000').text(`Invoice for Order #${order._id}`);
    doc.fontSize(12).fillColor('#333333').text(`Date: ${new Date(order.createdAt).toLocaleDateString()}`);
    doc.text(`Payment Status: ${order.isPaid ? 'PAID' : 'PENDING'}`);
    doc.text(`Payment Method: ${order.paymentMethod}`);
    doc.moveDown();

    // Shipping details
    doc.fontSize(14).text('Shipping Address:');
    doc.fontSize(12).text(order.shippingAddress.fullName || order.user.name);
    if (order.shippingAddress.phone) doc.text(`Phone: ${order.shippingAddress.phone}`);
    doc.text(order.shippingAddress.addressLine1);
    if (order.shippingAddress.addressLine2) doc.text(order.shippingAddress.addressLine2);
    doc.text(`${order.shippingAddress.city}, ${order.shippingAddress.state} - ${order.shippingAddress.postalCode}`);
    doc.text(order.shippingAddress.country);
    doc.moveDown();

    // Items table header
    const tableTop = doc.y;
    doc.font('Helvetica-Bold');
    doc.text('Item', 50, tableTop);
    doc.text('Qty', 350, tableTop);
    doc.text('Price', 400, tableTop);
    doc.text('Total', 480, tableTop);

    // Line separator
    doc.moveTo(50, tableTop + 15).lineTo(550, tableTop + 15).stroke();

    // Items
    let currentY = tableTop + 30;
    doc.font('Helvetica');
    for (const item of order.orderItems) {
        doc.text(item.name, 50, currentY, { width: 280 });
        doc.text(item.qty.toString(), 350, currentY);
        doc.text(`Rs. ${item.price.toFixed(2)}`, 400, currentY);
        doc.text(`Rs. ${(item.price * item.qty).toFixed(2)}`, 480, currentY);
        currentY += 25;
    }

    // Line separator
    doc.moveTo(50, currentY).lineTo(550, currentY).stroke();
    currentY += 20;

    // Totals
    doc.font('Helvetica-Bold');
    doc.text('Subtotal:', 380, currentY);
    doc.font('Helvetica').text(`Rs. ${order.itemsPrice.toFixed(2)}`, 480, currentY);
    currentY += 20;

    doc.font('Helvetica-Bold').text('Shipping:', 380, currentY);
    doc.font('Helvetica').text(`Rs. ${order.shippingPrice.toFixed(2)}`, 480, currentY);
    currentY += 20;

    doc.font('Helvetica-Bold').text('Tax:', 380, currentY);
    doc.font('Helvetica').text(`Rs. ${order.taxPrice.toFixed(2)}`, 480, currentY);
    currentY += 20;

    doc.moveTo(380, currentY).lineTo(550, currentY).stroke();
    currentY += 10;

    doc.font('Helvetica-Bold').fontSize(14).text('Total:', 380, currentY);
    doc.fontSize(14).text(`Rs. ${order.totalPrice.toFixed(2)}`, 480, currentY);

    // Footer
    doc.moveDown(4);
    doc.fontSize(10).fillColor('#64748b').text('Thank you for shopping with Dream Look Smart Hub!', { align: 'center' });

    doc.end();
});

// @desc    Create Razorpay Order
// @route   POST /api/orders/:id/razorpay
// @access  Private
const createRazorpayOrder = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) { res.status(404); throw new Error('Order not found'); }

    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
        res.status(500);
        throw new Error('Razorpay keys are not configured in environment variables');
    }

    const razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
    });

    const options = {
        amount: Math.round(order.totalPrice * 100), // convert to paise
        currency: "INR",
        receipt: `receipt_order_${order._id}`,
    };

    try {
        const razorpayOrder = await razorpay.orders.create(options);
        res.json({
            id: razorpayOrder.id,
            amount: razorpayOrder.amount,
            currency: razorpayOrder.currency,
        });
    } catch (error) {
        console.error('Razorpay Error:', error);
        res.status(error.statusCode || 500);
        throw new Error(error.error ? error.error.description : 'Failed to create Razorpay order');
    }
});

// @desc    Verify Razorpay Payment
// @route   POST /api/orders/:id/verify-payment
// @access  Private
const verifyRazorpayPayment = asyncHandler(async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    // Cryptographic validation
    const sign = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSign = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(sign.toString())
        .digest("hex");

    if (razorpay_signature === expectedSign) {
        const order = await Order.findById(req.params.id);

        if (!order) {
            res.status(404);
            throw new Error('Order not found');
        }

        order.isPaid = true;
        order.paidAt = Date.now();
        order.paymentResult = {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
            status: "COMPLETED",
            update_time: Date.now().toString(),
        };

        if (order.pointsRedeemed > 0) {
            const user = await require('../models/User.js').findById(order.user);
            if (user && user.rewardPoints >= order.pointsRedeemed) {
                user.rewardPoints -= order.pointsRedeemed;
                await user.save();
            }
        }

        await order.save();
        res.json({ message: "Payment verified successfully", order });
    } else {
        res.status(400);
        throw new Error("Invalid signature sent!");
    }
});

// @desc    Request Order Return
// @route   POST /api/orders/:id/return
// @access  Private
const requestOrderReturn = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    const { reason } = req.body;

    if (!order) {
        res.status(404);
        throw new Error('Order not found');
    }

    // Only original user can request return
    if (order.user.toString() !== req.user._id.toString()) {
        res.status(401);
        throw new Error('Not authorized to return this order');
    }

    if (!order.isDelivered) {
        res.status(400);
        throw new Error('Cannot return an order that has not been delivered');
    }

    // Check if within 7 days
    const deliveryDate = new Date(order.deliveredAt);
    const currentDate = new Date();
    const diffTime = Math.abs(currentDate - deliveryDate);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays > 7) {
        res.status(400);
        throw new Error('Return window has expired (7 days max)');
    }

    if (order.returnStatus !== 'Not Requested') {
        res.status(400);
        throw new Error(`Return already processed or is pending: ${order.returnStatus}`);
    }

    order.returnStatus = 'Return Requested';
    order.returnReason = reason || 'Customer Requested Returns';
    order.isReturned = true;

    order.trackingTimeline.push({
        status: 'Return Requested',
        description: `Customer requested a return: ${reason}`,
        location: 'Customer Location',
        timestamp: Date.now()
    });

    const updatedOrder = await order.save();
    res.json(updatedOrder);
});

// @desc    Process Order Return (Approve/Reject/Refund)
// @route   PUT /api/orders/:id/return/process
// @access  Private/Admin
const processOrderReturn = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    const { action, adminMessage } = req.body; // action: 'approve', 'reject', 'refund'

    if (!order) {
        res.status(404);
        throw new Error('Order not found');
    }

    if (order.returnStatus === 'Not Requested') {
        res.status(400);
        throw new Error('No return requested for this order');
    }

    let newStatus = '';
    let timelineStatus = '';
    let descriptionStr = adminMessage || '';

    if (action === 'approve') {
        newStatus = 'Return Approved';
        timelineStatus = 'Return Approved';
        descriptionStr = descriptionStr || 'Return request has been approved.';
    } else if (action === 'reject') {
        newStatus = 'Return Rejected';
        timelineStatus = 'Return Rejected';
        descriptionStr = descriptionStr || 'Return request was rejected by admin.';
    } else if (action === 'refund') {
        if (order.returnStatus !== 'Return Approved') {
            res.status(400);
            throw new Error('Must approve return before issuing refund');
        }
        newStatus = 'Refunded';
        timelineStatus = 'Refunded';
        descriptionStr = descriptionStr || `A refund of Rs. ${order.totalPrice} has been processed back to original payment method.`;
    } else {
        res.status(400);
        throw new Error('Invalid return processing action');
    }

    order.returnStatus = newStatus;
    order.currentStatus = newStatus;

    order.trackingTimeline.push({
        status: timelineStatus,
        description: descriptionStr,
        location: 'Admin Node',
        timestamp: Date.now()
    });

    const updatedOrder = await order.save();
    res.json(updatedOrder);
});

module.exports = {
    addOrderItems,
    getOrderById,
    updateOrderToPaid,
    updateOrderToDelivered,
    updateOrderStatus,
    getMyOrders,
    getOrders,
    getOrderStats,
    downloadInvoice,
    createRazorpayOrder,
    verifyRazorpayPayment,
    requestOrderReturn,
    processOrderReturn,
    checkProductPurchase
};
