// Firebase 콘솔에서 복사한 웹 앱의 const firebaseConfig = { ... } 코드로 아래 선언을 교체하세요.
// 브라우저에 공개되는 파일입니다. 서비스 계정 JSON이나 비공개 키는 넣지 마세요.
const firebaseConfig = {
  apiKey: 'AIzaSyCfVu8RLrBIv4hh_o_E_myrLzE5zNDgoTQ',
  authDomain: 'mobileapp-5651a.firebaseapp.com',
  projectId: 'mobileapp-5651a',
  storageBucket: 'mobileapp-5651a.firebasestorage.app',
  messagingSenderId: '932697448301',
  appId: '1:932697448301:web:31f36ce1f91817a8834464',
  // measurementId: '', // Google Analytics 사용 시
  // databaseURL: '', // Realtime Database 사용 시
}

if (typeof window !== 'undefined') window.firebaseConfig = firebaseConfig
export default firebaseConfig
