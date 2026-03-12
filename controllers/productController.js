const asyncHandler = require('express-async-handler');
const Product = require('../models/Product.js');

// @desc    Fetch all products
// @route   GET /api/products
// @access  Public
const getProducts = asyncHandler(async (req, res) => {
    const pageSize = 8;
    const page = Number(req.query.pageNumber) || 1;

    const keyword = req.query.keyword
        ? {
            $or: [
                { name: { $regex: req.query.keyword, $options: 'i' } },
                { brand: { $regex: req.query.keyword, $options: 'i' } },
                { category: { $regex: req.query.keyword, $options: 'i' } },
            ]
        }
        : {};

    const filters = {};
    if (req.query.category) filters.category = req.query.category;
    if (req.query.sizes) filters.sizes = { $in: req.query.sizes.split(',') };
    if (req.query.color) filters.color = req.query.color;
    if (req.query.brand) filters.brand = req.query.brand;
    if (req.query.design) filters.design = req.query.design;
    if (req.query.fit) filters.fit = req.query.fit;
    if (req.query.sleeve) filters.sleeve = req.query.sleeve;
    if (req.query.neck) filters.neck = req.query.neck;
    if (req.query.type) filters.type = req.query.type;
    if (req.query.offers) filters.offers = req.query.offers;
    if (req.query.discount) filters.discount = { $gte: Number(req.query.discount) };
    if (req.query.rating) filters.rating = { $gte: Number(req.query.rating) };

    // Combine keyword search and filters
    const query = { ...keyword, ...filters };

    const count = await Product.countDocuments(query);
    const products = await Product.find(query)
        .limit(pageSize)
        .skip(pageSize * (page - 1));

    res.json({ products, page, pages: Math.ceil(count / pageSize) });
});

// @desc    Fetch single product
// @route   GET /api/products/:id
// @access  Public
const getProductById = asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id);

    if (product) {
        // Increment views for AI Trend Predictor
        product.views = (product.views || 0) + 1;
        await product.save();
        res.json(product);
    } else {
        res.status(404);
        throw new Error('Product not found');
    }
});

// @desc    Delete a product
// @route   DELETE /api/products/:id
// @access  Private/Admin
const deleteProduct = asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id);

    if (product) {
        await Product.deleteOne({ _id: product._id });
        res.json({ message: 'Product removed' });
    } else {
        res.status(404);
        throw new Error('Product not found');
    }
});

// @desc    Create a product
// @route   POST /api/products
// @access  Private/Admin
// @desc    Create a product
// @route   POST /api/products
// @access  Private/Admin
const createProduct = asyncHandler(async (req, res) => {
    if (req.body && Object.keys(req.body).length > 0) {
        // Create with actual data
        const product = new Product({
            user: req.user._id,
            ...req.body
        });
        const createdProduct = await product.save();
        return res.status(201).json(createdProduct);
    }

    // Fallback to old dummy product creation
    const product = new Product({
        name: 'Sample name',
        price: 0,
        user: req.user._id,
        image: '/images/sample.jpg',
        images: ['/images/sample.jpg'], // Initialize with sample
        brand: 'Sample brand',
        category: 'Sample category',
        countInStock: 0,
        numReviews: 0,
        description: 'Sample description',
    });

    const createdProduct = await product.save();
    res.status(201).json(createdProduct);
});

// @desc    Update a product
// @route   PUT /api/products/:id
// @access  Private/Admin
const updateProduct = asyncHandler(async (req, res) => {
    const {
        name,
        price,
        description,
        image,
        images, // Add images array
        brand,
        category,
        countInStock,
        sizes,
        color,
        discount,
    } = req.body;

    const product = await Product.findById(req.params.id);

    if (product) {
        product.name = name;
        product.price = price;
        product.description = description;
        product.image = image;
        product.images = images || [image]; // Use provided images or fallback to single image
        product.brand = brand;
        product.category = category;
        product.countInStock = countInStock;
        if (sizes) product.sizes = sizes;
        if (color) product.color = color;
        if (discount !== undefined) product.discount = discount;

        const updatedProduct = await product.save();
        res.json(updatedProduct);
    } else {
        res.status(404);
        throw new Error('Product not found');
    }
});

const Order = require('../models/Order.js');

// @desc    Create new review
// @route   POST /api/products/:id/reviews
// @access  Private
const createProductReview = asyncHandler(async (req, res) => {
    const { rating, comment } = req.body;
    const product = await Product.findById(req.params.id);

    if (product) {
        // Enforce Purchase History Logic
        const hasBought = await Order.findOne({
            user: req.user._id,
            isPaid: true,
            'orderItems.product': product._id
        });

        if (!hasBought) {
            res.status(403);
            throw new Error('You can only review products that you have successfully purchased and paid for.');
        }

        const alreadyReviewed = product.reviews.find(
            (r) => r.user.toString() === req.user._id.toString()
        );

        if (alreadyReviewed) {
            res.status(400);
            throw new Error('Product already reviewed');
        }

        const review = {
            name: req.user.name,
            rating: Number(rating),
            comment,
            user: req.user._id,
        };

        product.reviews.push(review);
        product.numReviews = product.reviews.length;
        product.rating =
            product.reviews.reduce((acc, item) => item.rating + acc, 0) /
            product.reviews.length;

        await product.save();
        res.status(201).json({ message: 'Review added' });
    } else {
        res.status(404);
        throw new Error('Product not found');
    }
});

// @desc    Delete a product review
// @route   DELETE /api/products/:id/reviews/:reviewId
// @access  Private/Admin
const deleteProductReview = asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id);

    if (product) {
        const reviewIndex = product.reviews.findIndex(r => r._id.toString() === req.params.reviewId);
        if (reviewIndex !== -1) {
            product.reviews.splice(reviewIndex, 1);
            product.numReviews = product.reviews.length;
            product.rating = product.reviews.length > 0
                ? product.reviews.reduce((acc, item) => item.rating + acc, 0) / product.reviews.length
                : 0;

            await product.save();
            res.json({ message: 'Review successfully deleted' });
        } else {
            res.status(404);
            throw new Error('Review not found');
        }
    } else {
        res.status(404);
        throw new Error('Product not found');
    }
});

// @desc    Get top rated products
// @route   GET /api/products/top
// @access  Public
const getTopProducts = asyncHandler(async (req, res) => {
    const products = await Product.find({}).sort({ rating: -1 }).limit(3);
    res.json(products);
});

module.exports = {
    getProducts,
    getProductById,
    deleteProduct,
    createProduct,
    updateProduct,
    createProductReview,
    deleteProductReview,
    getTopProducts,
};
