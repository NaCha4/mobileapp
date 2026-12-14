import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { onRequest } from 'firebase-functions/v2/https'
import { defineJsonSecret, defineSecret } from 'firebase-functions/params'
import { aiHandler } from './ai.mjs'
import { npcAction } from './npc.mjs'
import { chatSource } from './ai-chat.mjs'
import nodemailer from 'nodemailer'
import { otpEmail } from './otp-email.mjs'
import { createOtp, otpHandler } from './otp.mjs'
import { siteUrl, webOrigins } from './web-origins.mjs'

const settings = defineJsonSecret('ERICA_OTP_CONFIG')
const app = initializeApp()
const aiKey = defineSecret('OPENAI_API_KEY')
export const ericaAi = onRequest({
  region: 'asia-northeast3',
  minInstances: 0,
  maxInstances: 1,
  cpu: 'gcf_gen1',
  concurrency: 1,
  memory: '256MiB',
  timeoutSeconds: 30,
  serviceAccount: 'erica-otp@mobileapp-5651a.iam.gserviceaccount.com',
  secrets: [aiKey],
  invoker: 'public',
}, aiHandler({
  getKey: () => aiKey.value(),
  npc: (uid, body, respond) => npcAction(getFirestore(app), uid, body, respond),
  readChat: (uid, request) => chatSource(getFirestore(app), uid, request),
  verify: async (token) => {
    const user = await getAuth(app).verifyIdToken(token)
    if (!user.email_verified || !user.email?.endsWith('@hanyang.ac.kr')) return null
    const profile = await getFirestore(app).collection('profiles').doc(user.uid).get()
    return profile.get('verified') === true ? user.uid : null
  },
}))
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
      ...otpEmail(code),
    }),
    issueLink: (address) => getAuth(app).generateSignInWithEmailLink(address, {
      url: siteUrl, handleCodeInApp: true,
    }),
  })
  return otpHandler(webOrigins, verify, '/')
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
