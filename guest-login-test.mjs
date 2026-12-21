import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Exercise the real request queue and account checks with controlled Firestore timing.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('./vendor/firebase.js')) return {
      shortCircuit:true, url:'data:text/javascript,export const { initializeApp, getAuth, getFirestore, connectAuthEmulator, connectFirestoreEmulator, onAuthStateChanged, isSignInWithEmailLink, signInAnonymously, doc, collection, query, where, onSnapshot, runTransaction } = globalThis.fakeSdk',
    }
    if (['./firebase-config.js','./otp-config.js'].includes(specifier))
      return { shortCircuit:true, url:'data:text/javascript,export default null' }
    return next(specifier, context)
  },
})
const noop = () => {}
const auth = { authStateReady:noop }
const docs = new Map()
let listener
Object.assign(globalThis, {
  location:new URL('http://localhost:4276/#home'), history:{ replaceState:noop }, window:new EventTarget(),
  fakeSdk:{
    initializeApp:noop, getAuth:()=>auth, getFirestore:noop, connectAuthEmulator:noop,
    connectFirestoreEmulator:noop, isSignInWithEmailLink:()=>false,
    onAuthStateChanged:(_,fn)=>{ listener = fn },
    signInAnonymously:()=>{ auth.currentUser = { uid:'guest1', isAnonymous:true }; listener(auth.currentUser) },
    doc:(_, ...parts)=>parts.join('/'), collection:noop, query:noop, where:noop,
    runTransaction:(_,fn)=>fn({
      get:key=>({ exists:()=>docs.has(key), data:()=>docs.get(key) }),
      set:(key,data)=>docs.set(key,data),
    }),
    onSnapshot(key,...args) {
      const next = args.at(-2)
      if (!key) next({ docs:[] })
      else {
        const send = (data,fromCache) => next({ metadata:{fromCache,hasPendingWrites:false}, data:()=>data })
        if (docs.has(key) && key.endsWith('/guest1')) {
          send(undefined,true)
          const timer = setTimeout(()=>send(docs.get(key),false),5)
          return ()=>clearTimeout(timer)
        }
        send(docs.get(key),false)
      }
      return noop
    },
  },
})
const { request } = await import('./public/firebase-web.js')
hooks.deregister()
test('first guest request waits for the new profile and preferences', async () => {
  const result = await request({ action:'guest' })
  assert.equal(result.me.guest,true)
  assert.equal(result.me.verified,false)
  assert.deepEqual(result.me.likes,[])
  assert.equal((await request()).u, result.u)
})
test('a guest cannot use a verified school profile', async () => {
  auth.currentUser = { uid:'wrong', isAnonymous:true }
  docs.set('profiles/wrong',{ verified:true, name:'Member' })
  docs.set('people/wrong',{ likes:[], blocked:[] })
  listener(auth.currentUser)
  await assert.rejects(request(), {status:403})
})
test('a returning guest retains the same identity', async () => {
  auth.currentUser = { uid:'returning', isAnonymous:true }
  docs.set('profiles/returning',{ guest:true, verified:false, name:'Guest' })
  docs.set('people/returning',{ likes:[], blocked:[] })
  listener(auth.currentUser)
  const state = await request()
  assert.equal(state.u,'returning')
  assert.equal(state.me.name,'Guest')
})
test('verified school sign-in still works', async () => {
  auth.currentUser = { uid:'student', isAnonymous:false, email:'test@hanyang.ac.kr', emailVerified:true }
  docs.set('profiles/student',{ verified:true, name:'Student' })
  docs.set('people/student',{ likes:[], blocked:[] })
  listener(auth.currentUser)
  const state = await request()
  assert.equal(state.me.verified,true)
  assert.equal(state.u,'student')
})
