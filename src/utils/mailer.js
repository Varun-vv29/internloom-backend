const nodemailer = require('nodemailer');
const env = require('../config/env');

/**
 * Build a mailer from nodemailer transport options (an SMTP URL string or an options object).
 * With no options the mailer is disabled and sending resolves to null.
 */
const createMailer = (transportOptions, from = env.mail.from) => {
  if (!transportOptions) {
    return { enabled: false, sendVerificationCode: async () => null };
  }
  const options = typeof transportOptions === 'string'
    ? { url: transportOptions, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 }
    : transportOptions;
  const transport = nodemailer.createTransport(options);

  return {
    enabled: true,
    sendVerificationCode: ({ to, code }) => transport.sendMail({
      from,
      to,
      subject: `Your InternLoom code: ${code}`,
      text: [
        `Your InternLoom verification code is ${code}.`,
        '',
        `It expires in ${env.otp.expiryMinutes} minutes.`,
        "If you didn't create an InternLoom account, you can ignore this email.",
      ].join('\n'),
    }),
  };
};

module.exports = createMailer(env.mail.url || null);
module.exports.createMailer = createMailer;
