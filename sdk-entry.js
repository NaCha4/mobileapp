export { initializeApp } from 'firebase/app'
export {
  getAuth,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signOut,
  connectAuthEmulator,
} from 'firebase/auth'
export {
  getFirestore,
  connectFirestoreEmulator,
  getDoc,
  getDocs,
  collection,
  doc,
  setDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  runTransaction,
  Bytes,
} from 'firebase/firestore'
