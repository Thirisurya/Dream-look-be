const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/userController.js');
const { protect, admin } = require('../middleware/authMiddleware.js');

router.route('/').post(registerUser).get(protect, admin, getUsers);
router.post('/login', authUser);
router.post('/forgot-password', forgotPassword);
router.put('/reset-password/:token', resetPassword);

router
    .route('/profile')
    .get(protect, getUserProfile)
    .put(protect, updateUserProfile);

router.route('/insights').get(protect, getUserInsights);
router.route('/addresses').post(protect, addUserAddress).get(protect, getAddresses);
router.route('/addresses/:id').put(protect, updateAddress).delete(protect, deleteAddress);
router.route('/addresses/:id/default').put(protect, setDefaultAddress);
router.route('/account').delete(protect, deleteUserAccount);

router
    .route('/:id')
    .delete(protect, admin, deleteUser)
    .get(protect, admin, getUserById)
    .put(protect, admin, updateUser);

router.route('/:id/block').put(protect, admin, blockUser);

module.exports = router;
