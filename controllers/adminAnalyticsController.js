const asyncHandler = require('express-async-handler');
const Product = require('../models/Product');
const Order = require('../models/Order');

// @desc    Get AI-based trend and inventory intelligence
// @route   GET /api/admin/intelligence
// @access  Private/Admin
const getIntelligenceMetrics = asyncHandler(async (req, res) => {
    // 1. Slow Moving Products / Dead Stock Alert
    // Criteria: High views (> 10) but low sales (revenue/qty is low relative to views), or older than 30 days and sold 0
    const products = await Product.find({});

    // For calculating sales velocity, we look at the orders
    const orders = await Order.find({ isPaid: true });

    const productSalesMap = {};
    products.forEach(p => {
        productSalesMap[p._id.toString()] = {
            id: p._id,
            name: p.name,
            image: p.image,
            category: p.category,
            views: p.views || 0,
            stock: p.countInStock,
            price: p.price,
            qtySold: 0,
            revenue: 0,
            wishlistAdditions: p.wishlistAdditions || 0,
            returnCount: p.returnCount || 0
        };
    });

    orders.forEach(order => {
        order.orderItems.forEach(item => {
            if (productSalesMap[item.product.toString()]) {
                productSalesMap[item.product.toString()].qtySold += item.qty;
                productSalesMap[item.product.toString()].revenue += (item.qty * item.price);
            }
        });
    });

    const productsData = Object.values(productSalesMap);

    // AI Restock Suggestions
    // Velocity: (Qty Sold / 30 days). If (Velocity * 14) > Current Stock, restock!
    // Since we don't have 30 days of data, we'll just simplify it: if stock < 5 and sales > 2
    const restockSuggestions = productsData
        .filter(p => p.stock < 10 && p.qtySold > 0)
        .sort((a, b) => b.qtySold - a.qtySold);

    // Trending Analyzer (High sales + High Views)
    const trendingProducts = productsData
        .sort((a, b) => (b.qtySold + b.views) - (a.qtySold + a.views))
        .slice(0, 5);

    // Slow Moving Alert (High Views but 0 sales, or just low sales)
    const slowMoving = productsData
        .filter(p => p.qtySold === 0 && p.views > 5)
        .sort((a, b) => b.views - a.views)
        .slice(0, 5);

    // Return Rate Monitor
    const mostReturned = productsData
        .filter(p => p.returnCount > 0)
        .sort((a, b) => b.returnCount - a.returnCount)
        .slice(0, 5);

    res.json({
        trendingProducts,
        restockSuggestions,
        slowMoving,
        mostReturned
    });
});

module.exports = {
    getIntelligenceMetrics
};
