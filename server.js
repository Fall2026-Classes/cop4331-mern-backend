const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const crypto = require('crypto');

const { User } = require('./models');

const {
  signToken
} = require('./middleware/auth');

const reviewsRouter =
  require('./routes/reviews');

const {
  sendVerificationEmail,
  sendPasswordResetEmail
} = require('./services/mailer');

require('dotenv').config();

const app = express();

app.use(cors());
app.use(express.json());


// ---------------------------------------------------------
// Health check
// ---------------------------------------------------------

app.get('/api/ping', (req, res) => {
  res.status(200).json({
    message: 'Hello World'
  });
});


// ---------------------------------------------------------
// Register user
// ---------------------------------------------------------

app.post('/api/users', async (req, res) => {
  const {
    login,
    password,
    email,
    firstName,
    lastName
  } = req.body || {};

  if (
    typeof login !== 'string' ||
    typeof password !== 'string' ||
    typeof email !== 'string' ||
    !login.trim() ||
    !password ||
    !email.trim()
  ) {
    return res.status(400).json({
      error:
        'login, password and email are required'
    });
  }

  const verificationToken =
    crypto.randomBytes(32).toString('hex');

  const verificationTokenHash =
    crypto
      .createHash('sha256')
      .update(verificationToken)
      .digest('hex');

  const verificationExpires =
    new Date(
      Date.now() +
      24 * 60 * 60 * 1000
    );

  let user;

  try {
    user = await User.create({
      login: login.trim(),

      password,

      email:
        email.trim().toLowerCase(),

      firstName:
        typeof firstName === 'string'
          ? firstName.trim()
          : undefined,

      lastName:
        typeof lastName === 'string'
          ? lastName.trim()
          : undefined,

      emailVerified: false,

      emailVerificationTokenHash:
        verificationTokenHash,

      emailVerificationExpires:
        verificationExpires
    });

    await sendVerificationEmail(
      user.email,
      verificationToken
    );

    return res.status(201).json({
      message:
        'User registered successfully. Check your email to verify your account.',

      user
    });
  } catch (error) {
    console.error(
      'Registration error:',
      error
    );

    if (user && user._id) {
      try {
        await User.deleteOne({
          _id: user._id,
          emailVerified: false
        });
      } catch (cleanupError) {
        console.error(
          'Failed to clean up unverified user:',
          cleanupError
        );
      }
    }

    if (error.code === 11000) {
      return res.status(409).json({
        error:
          'Login or email already exists'
      });
    }

    if (
      error.name === 'ValidationError'
    ) {
      return res.status(400).json({
        error: error.message
      });
    }

    return res.status(500).json({
      error: 'Registration failed'
    });
  }
});


// ---------------------------------------------------------
// Verify email
// ---------------------------------------------------------

app.get(
  '/api/auth/verify-email',
  async (req, res) => {
    const { token } = req.query;

    if (
      typeof token !== 'string' ||
      !token
    ) {
      return res.status(400).json({
        error:
          'Verification token is required'
      });
    }

    const tokenHash =
      crypto
        .createHash('sha256')
        .update(token)
        .digest('hex');

    try {
      const user =
        await User.findOne({
          emailVerificationTokenHash:
            tokenHash,

          emailVerificationExpires: {
            $gt: new Date()
          }
        }).select(
          '+emailVerificationTokenHash +emailVerificationExpires'
        );

      if (!user) {
        return res.status(400).json({
          error:
            'Invalid or expired verification token'
        });
      }

      user.emailVerified = true;

      user.emailVerificationTokenHash =
        undefined;

      user.emailVerificationExpires =
        undefined;

      await user.save();

      return res.status(200).json({
        message:
          'Email verified successfully. You can now log in.'
      });
    } catch (error) {
      console.error(
        'Email verification error:',
        error
      );

      return res.status(500).json({
        error:
          'Email verification failed'
      });
    }
  }
);


// ---------------------------------------------------------
// Login
// ---------------------------------------------------------

app.post(
  '/api/auth/login',
  async (req, res) => {
    const {
      login,
      password
    } = req.body || {};

    if (
      typeof login !== 'string' ||
      typeof password !== 'string'
    ) {
      return res.status(401).json({
        error:
          'Invalid login or password'
      });
    }

    try {
      const user =
        await User.findOne({
          login: login.trim()
        }).select('+password');

      if (
        !user ||
        !(await user.checkPassword(password))
      ) {
        return res.status(401).json({
          error:
            'Invalid login or password'
        });
      }

      if (!user.emailVerified) {
        return res.status(403).json({
          error:
            'Please verify your email before logging in'
        });
      }

      return res.status(200).json({
        ...user.toJSON(),

        token:
          signToken(user)
      });
    } catch (error) {
      console.error(
        'Login error:',
        error
      );

      return res.status(500).json({
        error: 'Login failed'
      });
    }
  }
);


// ---------------------------------------------------------
// Forgot password
// ---------------------------------------------------------
//
// POST /api/auth/forgot-password
//
// Body:
// {
//   "email": "user@example.com"
// }
//
// We intentionally return the same response whether the
// email exists or not, so people cannot discover accounts.
//

app.post(
  '/api/auth/forgot-password',
  async (req, res) => {
    const { email } = req.body || {};

    if (
      typeof email !== 'string' ||
      !email.trim()
    ) {
      return res.status(400).json({
        error:
          'Email is required'
      });
    }

    const genericResponse = {
      message:
        'If an account exists for that email, a password reset link has been sent.'
    };

    try {
      const user =
        await User.findOne({
          email:
            email.trim().toLowerCase()
        });

      // Do not reveal that the account does not exist.
      if (!user) {
        return res
          .status(200)
          .json(genericResponse);
      }

      const resetToken =
        crypto
          .randomBytes(32)
          .toString('hex');

      const resetTokenHash =
        crypto
          .createHash('sha256')
          .update(resetToken)
          .digest('hex');

      user.passwordResetTokenHash =
        resetTokenHash;

      // Password reset expires after 1 hour.
      user.passwordResetExpires =
        new Date(
          Date.now() +
          60 * 60 * 1000
        );

      await user.save();

      try {
        await sendPasswordResetEmail(
          user.email,
          resetToken
        );
      } catch (emailError) {
        // Clear the reset token if the email could
        // not actually be sent.
        user.passwordResetTokenHash =
          undefined;

        user.passwordResetExpires =
          undefined;

        await user.save();

        console.error(
          'Password reset email error:',
          emailError
        );

        return res.status(500).json({
          error:
            'Could not send password reset email'
        });
      }

      return res
        .status(200)
        .json(genericResponse);

    } catch (error) {
      console.error(
        'Forgot password error:',
        error
      );

      return res.status(500).json({
        error:
          'Password recovery failed'
      });
    }
  }
);


// ---------------------------------------------------------
// Reset password
// ---------------------------------------------------------
//
// POST /api/auth/reset-password
//
// Body:
// {
//   "token": "...",
//   "password": "new password"
// }
//

app.post(
  '/api/auth/reset-password',
  async (req, res) => {
    const {
      token,
      password
    } = req.body || {};

    if (
      typeof token !== 'string' ||
      !token ||
      typeof password !== 'string' ||
      !password
    ) {
      return res.status(400).json({
        error:
          'Reset token and new password are required'
      });
    }

    // Match the frontend's current minimum password length.
    if (password.length < 6) {
      return res.status(400).json({
        error:
          'Password must be at least 6 characters'
      });
    }

    const resetTokenHash =
      crypto
        .createHash('sha256')
        .update(token)
        .digest('hex');

    try {
      const user =
        await User.findOne({
          passwordResetTokenHash:
            resetTokenHash,

          passwordResetExpires: {
            $gt: new Date()
          }
        }).select(
          '+passwordResetTokenHash +passwordResetExpires'
        );

      if (!user) {
        return res.status(400).json({
          error:
            'Invalid or expired password reset token'
        });
      }

      // Setting password triggers the User pre-save
      // hook, which bcrypt-hashes the new password.
      user.password =
        password;

      // Make token one-time use.
      user.passwordResetTokenHash =
        undefined;

      user.passwordResetExpires =
        undefined;

      await user.save();

      return res.status(200).json({
        message:
          'Password reset successfully. You can now log in with your new password.'
      });

    } catch (error) {
      console.error(
        'Reset password error:',
        error
      );

      return res.status(500).json({
        error:
          'Password reset failed'
      });
    }
  }
);


// ---------------------------------------------------------
// Reviews
// ---------------------------------------------------------

app.use(
  '/api/reviews',
  reviewsRouter
);


// ---------------------------------------------------------
// MongoDB connection
// ---------------------------------------------------------

const MONGODB_URI =
  process.env.MONGODB_URI;

const PORT =
  process.env.PORT || 5000;

async function startServer() {
  try {
    if (!MONGODB_URI) {
      throw new Error(
        'MONGODB_URI is not configured'
      );
    }

    await mongoose.connect(
      MONGODB_URI
    );

    console.log(
      'MongoDB connected successfully via Mongoose'
    );

    app.listen(
      PORT,
      '0.0.0.0',
      () => {
        console.log(
          `Server running on port ${PORT}`
        );
      }
    );
  } catch (error) {
    console.error(
      'Server startup failed:',
      error
    );

    process.exit(1);
  }
}


if (require.main === module) {
  startServer();
}


module.exports = app;