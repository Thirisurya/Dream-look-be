const mongoose = require('mongoose');

const reviewSchema = mongoose.Schema(
    {
        name: { type: String, required: true },
        rating: { type: Number, required: true },
        comment: { type: String, required: true },
        user: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            ref: 'User'
        },
    },
    {
        timestamps: true,
    }
);

const productSchema = mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            ref: 'User'
        },
        name: {
            type: String,
            required: true
        },
        image: {
            type: String,
            required: true
        },
        images: [
            {
                type: String,
            }
        ],
        brand: {
            type: String,
            required: true
        },
        category: {
            type: String,
            required: true,
            index: true // Indexing for faster filtering
        },
        description: {
            type: String,
            required: true
        },
        reviews: [reviewSchema],
        rating: {
            type: Number,
            required: true,
            default: 0
        },
        numReviews: {
            type: Number,
            required: true,
            default: 0
        },
        price: {
            type: Number,
            required: true,
            default: 0,
            index: true // Indexing for sort/filter
        },
        countInStock: {
            type: Number,
            required: true,
            default: 0
        },
        sizes: [String],
        color: String,
        design: String,
        fit: String,
        sleeve: String,
        neck: String,
        type: String,
        offers: String,
        discount: {
            type: Number,
            default: 0
        },
        tags: [String],
        badges: [String],
        returnCount: { type: Number, default: 0 },
        wishlistAdditions: { type: Number, default: 0 },
        views: { type: Number, default: 0 }
    },
    {
        timestamps: true,
    }
);

const Product = mongoose.model('Product', productSchema);

module.exports = Product;
