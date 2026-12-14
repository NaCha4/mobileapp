import { createServer } from 'node:http'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import nodemailer from 'nodemailer'
import config from './public/firebase-config.js'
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
    subject: '에리카쉐어 인증 코드',
    text: '에리카쉐어에 ' + code + ' 를 3분 안에 입력하세요. 본인이 요청하지 않았다면 무시하세요.',
  }),
  issueLink: (email) => getAuth(app).generateSignInWithEmailLink(email, {
    url: url.href, handleCodeInApp: true,
  }),
})
createServer(otpHandler(url.origin, verify)).listen(Number(env.PORT || 4177))
