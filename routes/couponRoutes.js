const express = require('express');
const router = express.Router();
const asyncHandler = require('express-async-handler');
const Coupon = require('../models/Coupon.js');
const { protect, admin } = require('../middleware/authMiddleware.js');

// @desc    Validate a coupon code
// @route   POST /api/coupons/validate
// @access  Public
const validateCoupon = asyncHandler(async (req, res) => {
    const { code } = req.body;
    const coupon = await Coupon.findOne({ code: code.toUpperCase() });

    if (coupon) {
        if (!coupon.isActive) {
            res.status(400);
            throw new Error('This coupon is no longer active.');
        }

        if (new Date(coupon.expiryDate) < new Date()) {
            res.status(400);
            throw new Error('This coupon has expired.');
        }

        res.json({
            code: coupon.code,
            discountPercentage: coupon.discountPercentage,
        });
    } else {
        res.status(404);
        throw new Error('Invalid coupon code.');
    }
});

// @desc    Create a new coupon
// @route   POST /api/coupons
// @access  Private/Admin
const createCoupon = asyncHandler(async (req, res) => {
    const { code, discountPercentage, daysValid } = req.body;

    const couponExists = await Coupon.findOne({ code: code.toUpperCase() });
    if (couponExists) {
        res.status(400);
        throw new Error('Coupon already exists');
    }

    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + (daysValid || 30));

    const coupon = await Coupon.create({
        code,
        discountPercentage,
        expiryDate
    });

    res.status(201).json(coupon);
});

router.post('/validate', validateCoupon);
router.route('/').post(protect, admin, createCoupon);

module.exports = router;
