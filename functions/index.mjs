import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { onRequest } from 'firebase-functions/v2/https'
import { defineJsonSecret } from 'firebase-functions/params'
import nodemailer from 'nodemailer'
import { createOtp, otpHandler } from './otp.mjs'

const settings = defineJsonSecret('ERICA_OTP_CONFIG')
const origin = 'https://nacha4.github.io'
const app = initializeApp()
let handle

function buildHandler() {
  const { email, password, key } = settings.value()
  const mail = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: email, pass: password },
    disableFileAccess: true, disableUrlAccess: true,
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
  })
  const verify = createOtp({
    db: getFirestore(app),
    key,
    send: (to, code) => mail.sendMail({
      from: { name: '에리카쉐어', address: email },
      to,
      subject: '에리카쉐어 인증 코드',
      text: '에리카쉐어 인증 코드 ' + code + '\n\n3분 안에 앱에 입력하세요. 다른 사람에게 알려주지 마세요. 본인이 요청하지 않았다면 이 메일을 무시하세요.',
    }),
    issueLink: (address) => getAuth(app).generateSignInWithEmailLink(address, {
      url: origin + '/mobileapp/', handleCodeInApp: true,
    }),
  })
  return otpHandler(origin, verify, '/')
}

export const emailOtp = onRequest({
  region: 'asia-northeast3',
  minInstances: 0,
  maxInstances: 1,
  cpu: 'gcf_gen1',
  concurrency: 1,
  memory: '256MiB',
  timeoutSeconds: 30,
  serviceAccount: 'erica-otp@mobileapp-5651a.iam.gserviceaccount.com',
  secrets: [settings],
  invoker: 'public',
}, (req, res) => {
  handle ??= buildHandler()
  return handle(req, res)
})
