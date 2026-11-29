const nodemailer = require('nodemailer');

function getTransporter() {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST,

    port: Number(
      process.env.EMAIL_PORT || 587
    ),

    secure:
      process.env.EMAIL_SECURE === 'true',

    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });
}


// ---------------------------------------------------------
// Email verification
// ---------------------------------------------------------

async function sendVerificationEmail(email, token) {
  const baseUrl = process.env.WEB_BASE_URL;

  if (!baseUrl) {
    throw new Error(
      'WEB_BASE_URL is not configured'
    );
  }

  const verificationUrl =
    `${baseUrl}/verify-email?token=${encodeURIComponent(token)}`;

  const transporter =
    getTransporter();

  await transporter.sendMail({
    from: process.env.EMAIL_FROM,

    to: email,

    subject:
      'Verify your ReelTalk account',

    text:
      `Welcome to ReelTalk!\n\n` +
      `Please verify your email address by opening this link:\n\n` +
      `${verificationUrl}\n\n` +
      `This verification link expires in 24 hours.`,

    html: `
      <div style="font-family: Arial, sans-serif;">
        <h2>Welcome to ReelTalk</h2>

        <p>
          Thanks for creating a ReelTalk account.
        </p>

        <p>
          Please verify your email address before logging in.
        </p>

        <p>
          <a
            href="${verificationUrl}"
            style="
              display: inline-block;
              padding: 12px 20px;
              background: #111827;
              color: white;
              text-decoration: none;
              border-radius: 6px;
            "
          >
            Verify Email
          </a>
        </p>

        <p>
          This verification link expires in 24 hours.
        </p>
      </div>
    `
  });
}


// ---------------------------------------------------------
// Password reset
// ---------------------------------------------------------

async function sendPasswordResetEmail(email, token) {
  const baseUrl =
    process.env.WEB_BASE_URL ||
    process.env.APP_BASE_URL;

  if (!baseUrl) {
    throw new Error(
      'WEB_BASE_URL or APP_BASE_URL is not configured'
    );
  }

  const resetUrl =
    `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;

  const transporter =
    getTransporter();

  await transporter.sendMail({
    from: process.env.EMAIL_FROM,

    to: email,

    subject:
      'Reset your ReelTalk password',

    text:
      `A password reset was requested for your ReelTalk account.\n\n` +
      `Open the following link to reset your password:\n\n` +
      `${resetUrl}\n\n` +
      `This link expires in 1 hour.\n\n` +
      `If you did not request this reset, you can ignore this email.`,

    html: `
      <div style="font-family: Arial, sans-serif;">
        <h2>Reset your ReelTalk password</h2>

        <p>
          A password reset was requested for your account.
        </p>

        <p>
          Click the button below to create a new password.
        </p>

        <p>
          <a
            href="${resetUrl}"
            style="
              display: inline-block;
              padding: 12px 20px;
              background: #111827;
              color: white;
              text-decoration: none;
              border-radius: 6px;
            "
          >
            Reset Password
          </a>
        </p>

        <p>
          This link expires in 1 hour.
        </p>

        <p>
          If you did not request a password reset,
          you can safely ignore this email.
        </p>

        <p>
          ${resetUrl}
        </p>
      </div>
    `
  });
}


module.exports = {
  sendVerificationEmail,
  sendPasswordResetEmail
};