const nodemailer = require('nodemailer');

const sendEmail = async (options) => {
    // Development/Local Fallback Bypass:
    // If we haven't set up actual passwords in the .env yet, we simply log the "email" locally
    // to prevent the frontend from experiencing a 500 Hard Crash during the demo!
    if (!process.env.EMAIL_PASS) {
        console.log('--- DEVELOPMENT MOCK EMAIL SENT ---');
        console.log(`To: ${options.email}`);
        console.log(`Subject: ${options.subject}`);
        console.log(`Message: ${options.message}`);
        console.log('-----------------------------------');
        return;
    }

    // 1. Create a transporter using SMTP (e.g., Mailtrap, Gmail, SendGrid)
    const transporter = nodemailer.createTransport({
        host: process.env.EMAIL_HOST || 'sandbox.smtp.mailtrap.io',
        port: process.env.EMAIL_PORT || 2525,
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS,
        },
    });

    // 2. Define the email options
    const message = {
        from: `${process.env.FROM_NAME || 'Dream Look Smart Hub'} <${process.env.FROM_EMAIL || 'noreply@dreamlook.com'}>`,
        to: options.email,
        subject: options.subject,
        text: options.message,
        // html: options.html // (Optional) for rich HTML emails
    };

    // 3. Send the email
    const info = await transporter.sendMail(message);

    console.log('Message sent: %s', info.messageId);
};

module.exports = sendEmail;
