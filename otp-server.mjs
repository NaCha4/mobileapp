import { createServer } from 'node:http'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import nodemailer from 'nodemailer'
import config from './public/firebase-config.js'
import { otpEmail } from './functions/otp-email.mjs'
import { createOtp, otpHandler } from './functions/otp.mjs'

const env = process.env
if (env.FIREBASE_AUTH_EMULATOR_HOST || env.FIRESTORE_EMULATOR_HOST)
  throw Error('Use the isolated web test for emulator mode')
const url = new URL(env.OTP_APP_URL)
if (url.protocol !== 'https:' || !env.MAIL_FROM || !/^smtps?:\/\//.test(env.SMTP_URL))
  throw Error('Configure HTTPS app URL and SMTP delivery')

const app = initializeApp({ projectId: config.projectId })
const mail = nodemailer.createTransport({
  url: env.SMTP_URL,
  requireTLS: true, disableFileAccess: true, disableUrlAccess: true,
})
const verify = createOtp({
  db: getFirestore(app),
  key: env.OTP_HMAC_KEY,
  send: (to, code) => mail.sendMail({
    from: env.MAIL_FROM,
    to,
    ...otpEmail(code),
  }),
  issueLink: (email) => getAuth(app).generateSignInWithEmailLink(email, {
    url: url.href, handleCodeInApp: true,
  }),
})
createServer(otpHandler(url.origin, verify)).listen(Number(env.PORT || 4177))
