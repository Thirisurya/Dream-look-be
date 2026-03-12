const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
        },
        email: {
            type: String,
            required: true,
            unique: true,
        },
        password: {
            type: String,
            required: true,
        },
        isAdmin: {
            type: Boolean,
            required: true,
            default: false,
        },
        isBlocked: {
            type: Boolean,
            required: true,
            default: false,
        },
        lastLogin: {
            type: Date,
        },
        avatar: {
            type: String,
            default: '/images/default-avatar.png'
        },
        addresses: [{
            label: { type: String, enum: ['Home', 'Work', 'Other'], default: 'Home' },
            fullName: { type: String, required: true },
            phone: { type: String, required: true },
            addressLine1: { type: String, required: true },
            addressLine2: { type: String }, // Landmark/Apartment
            city: { type: String, required: true },
            state: { type: String, required: true },
            postalCode: { type: String, required: true },
            country: { type: String, required: true, default: 'India' },
            isDefault: { type: Boolean, default: false }
        }],
        rewardPoints: {
            type: Number,
            default: 0
        },
        stylePreferences: [{
            type: String,
            enum: ['Casual', 'Formal', 'Streetwear', 'Athleisure', 'Vintage']
        }],
        notifications: [{
            title: String,
            message: String,
            isRead: { type: Boolean, default: false },
            date: { type: Date, default: Date.now },
            type: { type: String, enum: ['Order', 'Promo', 'System'] }
        }],
        resetPasswordToken: String,
        resetPasswordExpire: Date
    },
    {
        timestamps: true,
    }
);

// Generate password reset token
userSchema.methods.getResetPasswordToken = function () {
    // Generate token
    const crypto = require('crypto');
    const resetToken = crypto.randomBytes(20).toString('hex');

    // Hash token and set to resetPasswordToken field
    this.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');

    // Set expire
    this.resetPasswordExpire = Date.now() + 10 * 60 * 1000; // 10 minutes

    return resetToken;
};

userSchema.methods.matchPassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

userSchema.pre('save', async function (next) {
    if (!this.isModified('password')) {
        next();
    }

    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
});

const User = mongoose.model('User', userSchema);

module.exports = User;
