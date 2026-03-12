const express = require('express');
const router = express.Router();
const {
    addOrderItems,
    getOrderById,
    updateOrderToPaid,
    updateOrderToDelivered,
    getMyOrders,
    getOrders,
    getOrderStats,
    downloadInvoice,
    createRazorpayOrder,
    verifyRazorpayPayment,
    updateOrderStatus,
    requestOrderReturn,
    processOrderReturn,
    checkProductPurchase
} = require('../controllers/orderController.js');
const { protect, admin } = require('../middleware/authMiddleware.js');

router.route('/').post(protect, addOrderItems).get(protect, admin, getOrders);
router.route('/stats').get(protect, admin, getOrderStats);
router.route('/myorders').get(protect, getMyOrders);
router.route('/check-purchase/:productId').get(protect, checkProductPurchase);
router.route('/:id').get(protect, getOrderById);
router.route('/:id/pay').put(protect, updateOrderToPaid);
router.route('/:id/razorpay').post(protect, createRazorpayOrder);
router.route('/:id/verify-payment').post(protect, verifyRazorpayPayment);
router.route('/:id/deliver').put(protect, admin, updateOrderToDelivered);
router.route('/:id/status').put(protect, admin, updateOrderStatus);
router.route('/:id/invoice').get(protect, downloadInvoice);

// Return Routes
router.route('/:id/return').post(protect, requestOrderReturn);
router.route('/:id/return/process').put(protect, admin, processOrderReturn);

module.exports = router;
