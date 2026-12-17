// This module is never served by Pages or packaged as a Firebase function.
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { aiHandler } from '../functions/ai.mjs'
import { chatSource } from '../functions/ai-chat.mjs'
import { npcAction } from '../functions/npc.mjs'
import { createOtp, otpHandler } from '../functions/otp.mjs'

// Use the same SDK instance as npcAction's Firestore field transforms.
const scoped = createRequire(new URL('../functions/index.mjs', import.meta.url))
const { initializeApp } = scoped('firebase-admin/app')
const { getAuth } = scoped('firebase-admin/auth')
const { getFirestore } = scoped('firebase-admin/firestore')

// Exercise the real validators and response parser without spending API credits.
async function exampleResponse(_, options) {
  const { text: { format }, input } = JSON.parse(options.body)
  const result = Object.fromEntries(format.schema.required.map(key => [key,null]))
  if (format.name === 'npc_reply') {
    Object.assign(result,{reply:'네, 이 조건으로 좋아요!',offer:true,declined:false})
  } else {
    result.inScope = true
    const source = input[0].content[0].text
    const text = source ? JSON.parse(source).map(m=>m.text).join(' ') : ''
    switch (format.name) {
      case 'draft':
      case 'terms':
        result.items = text.match(/계산기|충전기|우산|피자|치킨|버거|샐러드|카메라/)?.[0] || text.slice(0,45)
        break
      case 'translate': result.translation = 'Example translation'; break
      case 'receipt': result.inScope = false; break // allow the browser OCR fallback
      case 'photo': result.keywords = ['계산기']; break
      case 'lendPhoto': Object.assign(result,{name:'예시 계산기',items:'계산기',keywords:['계산기']}); break
    }
  }
  return {ok:true, json:async()=>({status:'completed',output:[
    {type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]},
  ]})}
}

export function localApi() {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
      process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080')
    throw Error('로컬 Auth 및 Firestore 에뮬레이터가 필요합니다.')
  const app = initializeApp({projectId:'demo-erica-share'})
  const auth = getAuth(app), db = getFirestore(app)
  const key = randomBytes(32).toString('hex')
  const modelKey = process.env.ERICA_LOCAL_OPENAI_API_KEY
  const origins = []
  const ai = aiHandler({
    origins, getKey:()=>modelKey || '', send:modelKey ? fetch : exampleResponse,
    verify:async token => {
      const user = await auth.verifyIdToken(token)
      if (!user.email_verified || !user.email?.endsWith('@hanyang.ac.kr')) return null
      return (await db.collection('profiles').doc(user.uid).get()).get('verified') ? user.uid : null
    },
    readChat:(uid,request)=>chatSource(db,uid,request),
    npc:(uid,body,respond)=>npcAction(db,uid,body,respond),
  })
  return async (req,res,port) => {
    if (!origins.length) origins.push('http://127.0.0.1:'+port, 'http://localhost:'+port)
    const origin = req.headers.origin
    if (!origins.includes(origin) || 'http://'+req.headers.host !== origin) return res.writeHead(403).end()
    if (req.url === '/otp') {
      let hint
      const verify = createOtp({ db,key,
        send:async (_,code)=>{ hint = code },
        issueLink:email=>auth.generateSignInWithEmailLink(email,{url:origin+'/',handleCodeInApp:true}),
      })
      return otpHandler(origin,async (...args)=>{
        const result = await verify(...args)
        if (result.data.sent) result.data.hint = hint
        return result
      })(req,res)
    }
    let raw = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 3050000) return res.writeHead(413).end()
    }
    let body
    try { body = JSON.parse(raw) } catch { return res.writeHead(400).end() }
    await ai({
      method:req.method, body, rawBody:Buffer.from(raw), get:header=>req.headers[header],
      is:type=>req.headers['content-type']?.split(';')[0] === type,
    },{
      set:(k,v)=>res.setHeader(k,v), sendStatus:code=>res.writeHead(code).end(),
      json:data=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data)),
    })
  }
}
