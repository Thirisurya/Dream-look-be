const asyncHandler = require('express-async-handler');
const User = require('../models/User.js');
const Order = require('../models/Order.js');
const generateToken = require('../utils/generateToken.js');
const crypto = require('crypto');
const sendEmail = require('../utils/sendEmail.js');

// @desc    Auth user & get token
// @route   POST /api/users/login
// @access  Public
const authUser = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    const user = await User.findOne({ email });

    if (user && user.isBlocked) {
        res.status(403);
        throw new Error('Your account has been suspended.');
    }

    if (user && (await user.matchPassword(password))) {
        // Record login time
        user.lastLogin = Date.now();
        await user.save();

        // Notify admins about the login
        const admins = await User.find({ isAdmin: true });
        for (const admin of admins) {
            // Don't notify the admin about their own logins to prevent spamming themselves
            if (admin._id.toString() !== user._id.toString()) {
                admin.notifications.push({
                    title: 'User Login Activity',
                    message: `User ${user.name} (${user.email}) has logged to the system.`,
                    type: 'System'
                });
                await admin.save();
            }
        }

        res.json({
            _id: user._id,
            name: user.name,
            email: user.email,
            isAdmin: user.isAdmin,
            avatar: user.avatar,
            token: generateToken(user._id),
        });
    } else {
        res.status(401);
        throw new Error('Invalid email or password');
    }
});

// @desc    Register a new user
// @route   POST /api/users
// @access  Public
const registerUser = asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;

    const userExists = await User.findOne({ email });

    if (userExists) {
        res.status(400);
        throw new Error('User already exists');
    }

    const user = await User.create({
        name,
        email,
        password,
    });

    if (user) {
        // Notify admins about the new registration
        const admins = await User.find({ isAdmin: true });
        for (const admin of admins) {
            admin.notifications.push({
                title: 'New Registration',
                message: `New user ${user.name} (${user.email}) has requested administrative access / signed up.`,
                type: 'System'
            });
            await admin.save();
        }

        res.status(201).json({
            _id: user._id,
            name: user.name,
            email: user.email,
            isAdmin: user.isAdmin,
            avatar: user.avatar,
            token: generateToken(user._id),
        });
    } else {
        res.status(400);
        throw new Error('Invalid user data');
    }
});

// @desc    Get user profile
// @route   GET /api/users/profile
// @access  Private
const getUserProfile = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);

    if (user) {
        res.json({
            _id: user._id,
            name: user.name,
            email: user.email,
            isAdmin: user.isAdmin,
            avatar: user.avatar,
            addresses: user.addresses,
            rewardPoints: user.rewardPoints,
            stylePreferences: user.stylePreferences,
            notifications: user.notifications
        });
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

// @desc    Update user profile
// @route   PUT /api/users/profile
// @access  Private
const updateUserProfile = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);

    if (user) {
        user.name = req.body.name || user.name;
        user.email = req.body.email || user.email;
        if (req.body.avatar) user.avatar = req.body.avatar;
        if (req.body.stylePreferences) user.stylePreferences = req.body.stylePreferences;

        if (req.body.password && req.body.currentPassword) {
            const isMatch = await user.matchPassword(req.body.currentPassword);
            if (!isMatch) {
                res.status(401);
                throw new Error('Incorrect current password');
            }
            user.password = req.body.password;
        }

        const updatedUser = await user.save();

        res.json({
            _id: updatedUser._id,
            name: updatedUser.name,
            email: updatedUser.email,
            isAdmin: updatedUser.isAdmin,
            avatar: updatedUser.avatar,
            token: generateToken(updatedUser._id),
        });
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

// @desc    Get user insights
// @route   GET /api/users/insights
// @access  Private
const getUserInsights = asyncHandler(async (req, res) => {
    const orders = await Order.find({ user: req.user._id, isPaid: true }).populate('orderItems.product');

    let totalSpent = 0;
    let categoriesCount = {};

    orders.forEach(order => {
        totalSpent += order.totalPrice;
        order.orderItems.forEach(item => {
            if (item.product && item.product.category) {
                categoriesCount[item.product.category] = (categoriesCount[item.product.category] || 0) + item.qty;
            }
        });
    });

    let favoriteCategory = 'None';
    let maxQty = 0;
    for (const [category, count] of Object.entries(categoriesCount)) {
        if (count > maxQty) {
            maxQty = count;
            favoriteCategory = category;
        }
    }

    res.json({
        totalOrders: orders.length,
        totalSpent: totalSpent.toFixed(2),
        favoriteCategory
    });
});

// @desc    Add new address
// @route   POST /api/users/addresses
// @access  Private
const addUserAddress = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);

    if (user) {
        // Validation: Phone must be 10 digit Indian syntax
        const phoneRegex = /^[6-9]\d{9}$/;
        if (!phoneRegex.test(req.body.phone)) {
            res.status(400);
            throw new Error('Invalid Indian Phone Number. Must be exactly 10 digits starting with 6-9.');
        }

        // Logic: If this is the first address, automatically make it default
        if (req.body.isDefault || user.addresses.length === 0) {
            user.addresses.forEach(a => a.isDefault = false); // Strip old defaults
            req.body.isDefault = true;
        }

        // Push new address
        user.addresses.push(req.body);

        await user.save();
        res.status(201).json(user.addresses);
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

// @desc    Get user addresses
// @route   GET /api/users/addresses
// @access  Private
const getAddresses = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    if (!user) {
        res.status(404);
        throw new Error('User not found');
    }
    res.json(user.addresses);
});

// @desc    Update address
// @route   PUT /api/users/addresses/:id
// @access  Private
const updateAddress = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    if (!user) {
        res.status(404);
        throw new Error('User not found');
    }

    const address = user.addresses.id(req.params.id);
    if (!address) {
        res.status(404);
        throw new Error('Address not found');
    }

    // Validation: Phone must be 10 digit Indian syntax
    if (req.body.phone) {
        const phoneRegex = /^[6-9]\d{9}$/;
        if (!phoneRegex.test(req.body.phone)) {
            res.status(400);
            throw new Error('Invalid Indian Phone Number. Must be exactly 10 digits starting with 6-9.');
        }
    }

    if (req.body.isDefault) {
        user.addresses.forEach(a => a.isDefault = false);
    }

    address.set(req.body);
    await user.save();
    res.json(user.addresses);
});

// @desc    Delete address
// @route   DELETE /api/users/addresses/:id
// @access  Private
const deleteAddress = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    if (!user) {
        res.status(404);
        throw new Error('User not found');
    }

    const address = user.addresses.id(req.params.id);
    if (!address) {
        res.status(404);
        throw new Error('Address not found');
    }

    user.addresses.pull(req.params.id);

    // Auto-fix if we deleted the default address
    if (address.isDefault && user.addresses.length > 0) {
        user.addresses[0].isDefault = true;
    }

    await user.save();
    res.json(user.addresses);
});

// @desc    Set default address
// @route   PUT /api/users/addresses/:id/default
// @access  Private
const setDefaultAddress = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    if (!user) {
        res.status(404);
        throw new Error('User not found');
    }

    const address = user.addresses.id(req.params.id);
    if (!address) {
        res.status(404);
        throw new Error('Address not found');
    }

    user.addresses.forEach(a => a.isDefault = false);
    address.isDefault = true;

    await user.save();
    res.json(user.addresses);
});

// @desc    Delete account
// @route   DELETE /api/users/account
// @access  Private
const deleteUserAccount = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);

    if (user) {
        // Can optionally check password here before deleting
        await User.deleteOne({ _id: user._id });
        res.json({ message: 'Account successfully deleted' });
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

// @desc    Get all users
// @route   GET /api/users
// @access  Private/Admin
const getUsers = asyncHandler(async (req, res) => {
    const users = await User.find({});
    res.json(users);
});

// @desc    Delete user
// @route   DELETE /api/users/:id
// @access  Private/Admin
const deleteUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);

    if (user) {
        await User.deleteOne({ _id: user._id });
        res.json({ message: 'User removed' });
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

// @desc    Get user by ID
// @route   GET /api/users/:id
// @access  Private/Admin
const getUserById = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id).select('-password');

    if (user) {
        res.json(user);
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

// @desc    Update user
// @route   PUT /api/users/:id
// @access  Private/Admin
const updateUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);

    if (user) {
        user.name = req.body.name || user.name;
        user.email = req.body.email || user.email;
        user.isAdmin = req.body.isAdmin;

        const updatedUser = await user.save();

        res.json({
            _id: updatedUser._id,
            name: updatedUser.name,
            email: updatedUser.email,
            isAdmin: updatedUser.isAdmin,
        });
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

// @desc    Block or unblock user
// @route   PUT /api/users/:id/block
// @access  Private/Admin
const blockUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);

    if (user) {
        if (user.isAdmin) {
            res.status(400);
            throw new Error('Cannot block an admin user');
        }

        user.isBlocked = !user.isBlocked;
        const updatedUser = await user.save();

        res.json({
            message: `User has been ${updatedUser.isBlocked ? 'blocked' : 'unblocked'}`,
        });
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

// @desc    Forgot Password
// @route   POST /api/users/forgot-password
// @access  Public
const forgotPassword = asyncHandler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email });

    if (!user) {
        res.status(404);
        throw new Error('There is no user with that email');
    }

    // Get reset token
    const resetToken = user.getResetPasswordToken();

    await user.save({ validateBeforeSave: false });

    // Format the URL for frontend pointing to reset page (Assuming frontend runs on port 5173, fallback to origin)
    const frontendUrl = req.headers.origin || 'http://localhost:5173';
    const resetUrl = `${frontendUrl}/reset-password/${resetToken}`;

    const message = `
        You are receiving this email because you (or someone else) has requested to reset the password for your account on Dream Look Smart Hub.
        
        Please click on the link below or paste it into your browser to complete the process:
        \n\n ${resetUrl} \n\n
        If you did not request this, please ignore this email and your password will remain unchanged.
        This reset link is only valid for 10 minutes.
    `;

    try {
        await sendEmail({
            email: user.email,
            subject: 'Password Reset Request - Dream Look Smart Hub',
            message
        });

        // Demo Modification: Since this is likely a presentation/demo, we will safely 
        // embed the `resetUrl` in the JSON response so they can click it in the network tab 
        // or frontend console, even if the user didn't receive the actual email in their inbox!
        res.status(200).json({
            success: true,
            message: 'Password reset link dispatched!',
            demoResetUrl: process.env.EMAIL_PASS ? undefined : resetUrl,
            resetToken: process.env.EMAIL_PASS ? undefined : resetToken
        });
    } catch (err) {
        console.error('Email could not be sent', err);
        user.resetPasswordToken = undefined;
        user.resetPasswordExpire = undefined;
        await user.save({ validateBeforeSave: false });

        res.status(500);
        throw new Error('Email sending failed. There might be an issue with the SMTP server configuration.');
    }
});

// @desc    Reset Password
// @route   PUT /api/users/reset-password/:token
// @access  Public
const resetPassword = asyncHandler(async (req, res) => {
    // Get hashed token
    const resetPasswordToken = crypto.createHash('sha256').update(req.params.token).digest('hex');

    const user = await User.findOne({
        resetPasswordToken,
        resetPasswordExpire: { $gt: Date.now() }
    });

    if (!user) {
        res.status(400);
        throw new Error('Invalid or expired token');
    }

    // Set new password
    user.password = req.body.password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;

    await user.save();

    res.status(200).json({
        success: true,
        message: 'Password successfully changed',
        token: generateToken(user._id)
    });
});

module.exports = {
    authUser,
    registerUser,
    getUserProfile,
    updateUserProfile,
    getUsers,
    deleteUser,
    getUserById,
    updateUser,
    blockUser,
    getUserInsights,
    addUserAddress,
    getAddresses,
    updateAddress,
    deleteAddress,
    setDefaultAddress,
    deleteUserAccount,
    forgotPassword,
    resetPassword,
};
