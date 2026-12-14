// One isolated, in-memory copy per page load. Never import the live adapter here.
import { transactionModel } from './domain.js'

export const sessionReady = Promise.resolve(true)
const now = Date.now()
const minutes = n => now + n * 60000
const users = {}
for (const [i, name] of ['윤서', '하늘', '민준', '서아', '지호', '다온'].entries()) {
  users[i + 1] = {
    name, email: 'student' + (i + 1) + '@example.invalid', verified: true,
    likes: [], blocked: [], seen: minutes(-30), chatReads: {},
  }
}
users[1].likes = ['pizza', 'sushi', 'battery', 'tripod']
users[1].bankBook = {
  revision: 1,
  entries: [
    { bank: '예시은행', number: '000-0000-0000', holder: '윤서', memo: '반띵 정산' },
    { bank: '데모뱅크', number: '000-0000-0001', holder: '윤서', memo: '대여용' },
  ],
}
const posts = []
function post(id, category, title, photo, place, price, start, body, options = {}) {
  const { host = String(2 + posts.length % 5), cap = 2, duration, ...extra } = options
  const food = duration === undefined
  const p = {
    id, host, kind: food ? 'food' : 'rent', title, photo, category, place, body, price, cap,
    created: minutes(Math.min(-posts.length * 3 - 2, start - 30)), at: minutes(start),
    members: [host], stage: 'open', offers: [], paid: {}, checks: [], reviews: [], revision: 0,
    items: title, ...(food
      ? { subtotal: price * cap - 2000, delivery: 2000, discount: 0, account: '예시은행 000-0000-0000 (' + users[host].name + ')' }
      : { deposit: 10000, end: minutes(start + duration) }),
    ...extra,
  }
  posts.push(p)
  return p
}

post('pizza', '피자', '페퍼로니 피자 L 한 판', 'pizza', '학생회관 앞', 8500, 18,
  '라지 한 판을 네 조각씩 나눠요. 갈릭 소스 하나씩 챙겨 드릴게요.')
post('chicken', '치킨', '반반 치킨과 치즈볼', 'chicken', '창의인재원 정문', 9000, 32,
  '후라이드 반, 양념 반으로 주문해요. 치즈볼은 두 개씩 나눠요.', { cap: 3, members: ['3', '5'], host: '3' })
post('sushi', '일식', '연어 모둠초밥 24피스', 'sushi', '학술정보관 입구', 12500, 45,
  '연어 6개와 모둠 6개씩 두 팩으로 포장 부탁할게요.')
post('burger', '버거', '더블치즈버거 세트', 'burger', '제1공학관', 7800, 55,
  '세트 3개 주문해요. 음료는 채팅으로 골라 주세요.', { cap: 3 })
post('pasta', '양식', '바질 크림 파스타 2인분', 'pasta', '디자인문화관', 9700, 70,
  '수업 끝나고 1층 로비에서 만나요. 피클은 따로 받아 올게요.')
post('salad', '샐러드', '닭가슴살 샐러드', 'salad', '체육관', 7200, 90,
  '드레싱은 따로 담아 달라고 할게요. 운동 끝나고 같이 받아요.', { cap: 4 })
post('rice', '한식', '돌솥비빔밥 두 그릇', 'Utensils', '학생회관', 8200, 110, '고추장은 따로 받을게요.')
post('snack', '분식', '떡볶이와 모둠튀김', 'Utensils', '호수공원', 5500, 120, '순한 맛으로 주문해요.', { cap: 3 })
post('noodle', '중식', '짜장면에 탕수육 소자', 'Utensils', '제2공학관', 10500, 140, '소스는 따로 부탁할게요.')
post('mala', '마라탕', '마라탕 1단계와 꿔바로우', 'Utensils', '경상관', 11000, 160, '땅콩 소스 들어가요.')
post('pho', '아시안', '양지 쌀국수 두 그릇', 'Utensils', '언론정보관', 9800, 175, '고수와 숙주는 따로 담아 드려요.')
post('bossam', '족발·보쌈', '보쌈 중자와 막국수', 'Utensils', '창의인재원', 11500, 200, '쌈 채소도 추가해요.', { cap: 3 })
post('grill', '고기·구이', '직화 삼겹살 덮밥', 'Utensils', '제3공학관', 8900, 230, '배달비 같이 아껴요.')
post('lunch', '도시락', '치킨마요 도시락', 'Utensils', '학술정보관', 5200, 270, '스터디 쉬는 시간에 만나요.', { cap: 4 })
post('coffee', '카페·디저트', '아이스 라떼와 소금빵', 'Utensils', '컨퍼런스홀', 6100, 300, '라떼 한 잔과 소금빵 하나씩이에요.')
post('fruit', '기타', '제철 과일 컵', 'Utensils', '본관 앞', 4800, 330, '포크도 함께 받아요.')

function rent(id, category, title, photo, place, price, start, duration, items, body, options) {
  return post(id, category, title, photo, place, price, start, body, { duration, items, ...options })
}
rent('calculator', '학습용품', '공학용 계산기 빌려주세요', 'Calculator', '제1공학관', 3000, 55, 120,
  '공학용 계산기', '시험 때 두 시간만 쓸게요. 복소수 계산이 되는 모델이면 좋겠어요.')
rent('battery', '전자기기', '보조배터리 잠깐 구해요', 'BatteryCharging', '학술정보관', 1500, 75, 180,
  '보조배터리와 C타입 케이블', '도서관에서 과제하는 동안 쓰고 같은 장소에서 돌려드릴게요.', { deposit: 5000 })
rent('tripod', '촬영장비', '발표 영상용 삼각대', 'Camera', '디자인문화관', 5000, 140, 360,
  '스마트폰 삼각대', '팀 프로젝트 인터뷰 촬영에 필요해요. 휴대폰 거치대도 있으면 좋겠어요.')
rent('umbrella', '생활용품', '장우산 하나 빌려요', 'Umbrella', '학생회관', 0, 25, 120,
  '장우산', '기숙사까지 다녀올게요. 물기를 닦아서 반납할게요.', { deposit: 0 })
rent('book', '도서', '일반물리학 교재 1권', 'BookOpen', '제2공학관', 2000, 100, 240,
  '일반물리학 1', '연습문제만 확인할게요. 필기는 하지 않아요.')
rent('racket', '스포츠', '배드민턴 라켓 두 자루', 'Volleyball', '체육관', 4000, 180, 90,
  '배드민턴 라켓 2개', '셔틀콕은 준비했어요. 라켓만 구해요.')
rent('tape', '공구', '전시 부스 실측용 줄자', 'Wrench', '디자인문화관', 1000, 200, 60,
  '5m 줄자', '부스 크기를 재고 바로 돌려드려요.', { deposit: 0 })
rent('tie', '의류·잡화', '면접용 남색 넥타이', 'Shirt', '컨퍼런스홀', 3000, 320, 180,
  '무지 넥타이', '모의 면접에 착용하려고 해요.')
rent('guitar', '악기', '동아리 연습용 통기타', 'Music', '학생회관', 6000, 400, 120,
  '통기타', '연습실 안에서만 사용할게요.', { deposit: 30000 })
rent('mat', '캠핑·야외', '피크닉 돗자리 구해요', 'Tent', '호수공원', 2000, 1440, 240,
  '4인용 돗자리', '동기들과 소풍을 가요. 깨끗이 닦아 돌려드릴게요.')
rent('game', '게임·취미', '보드게임 하루 빌려요', 'Gamepad2', '경상관', 3500, 1500, 1440,
  '4인용 보드게임', '네 명이 할 수 있는 게임이면 좋아요.')
rent('box', '기타', '이삿짐 운반 카트', 'Package', '창의인재원', 5000, 1690, 120,
  '접이식 카트', '기숙사 짐을 옮길 예정이에요.')

// Keep each conversation tied to a real membership or rental offer in this copy.
const party = post('party', '치킨', '순살 간장치킨 한 마리', 'chicken', '창의인재원 정문', 9800, 35,
  '두 팩에 나눠서 주문할게요. 정문 벤치에서 만나요.', {
    host: '1', members: ['1', '2'], stage: 'pay', paid: { 2: 'sent' },
  })
const cable = rent('cable', '전자기기', '발표용 USB-C HDMI 젠더', 'Cable', '제1공학관', 2000, 160, 90,
  'USB-C HDMI 젠더', '노트북과 강의실 프로젝터를 연결하려고 해요.', { host: '1', offers: ['3', '4'] })
const camera = rent('camera', '촬영장비', '축제 기록용 필름 카메라', 'Camera', '학생회관', 8000, -60, 360,
  '필름 카메라와 스트랩', '필름은 따로 준비했어요.', {
    host: '1', members: ['1', '5'], offers: ['5'], stage: 'using', deposit: 30000, paid: { 1: 'ok' },
  })
const dinner = post('dinner', '양식', '토마토 파스타 두 그릇', 'pasta', '경상관', 9000, -1440,
  '로비에서 한 그릇씩 받아요.', {
    host: '6', members: ['6', '1'], stage: 'done', paid: { 1: 'ok' },
    reviews: [{ from: '6', to: '1', stars: 5, text: '시간 맞춰 와 주셔서 따뜻할 때 나눠 먹었어요!' }],
  })
rent('old-book', '도서', '미적분학 교재 빌려요', 'BookOpen', '학술정보관', 2000, -4320, 240,
  '미적분학 교재', '스터디에서 잠깐 참고하려고 해요.', {
    host: '3', members: ['3', '1'], offers: ['1'], stage: 'done', paid: { 3: 'ok' },
    reviews: [
      { from: '3', to: '1', stars: 5, text: '책 상태도 좋고 약속 장소도 찾기 쉽게 알려 주셨어요.' },
      { from: '1', to: '3', stars: 5, text: '깨끗하게 반납해 주셔서 감사해요.' },
    ],
  })
post('cancelled', '버거', '새우버거 세트 반띵', 'burger', '학생회관', 6900, -2880,
  '세트 두 개 주문해요.', { host: '1', stage: 'cancel', reason: '매장 재료가 소진되어 주문을 취소했어요.' })

const messages = []
function message(post, room, from, offset, text) {
  messages.push({ id: 'msg-' + messages.length, pid: post.id, host: post.host, room, from, at: minutes(offset), text })
}
message(dinner, '', '6', -1445, '로비에 도착했어요. 엘리베이터 앞에 있어요!')
message(dinner, '', '1', -1443, '찾았어요! 맛있게 드세요 😊')
message(camera, '5', '5', -70, '스트랩이랑 여분 배터리도 넣어 뒀어요.')
message(camera, '5', '1', -62, '감사합니다! 반납도 학생회관에서 할게요.')
message(cable, '4', '4', -24, '제 젠더는 HDMI만 연결할 수 있는데 괜찮으세요?')
message(party, '', '2', -18, '혹시 치킨무도 추가하실까요?')
message(party, '', '1', -16, '네, 기본으로 두 개 온대요. 하나씩 나눠요!')
message(cable, '3', '3', -10, '지금 제1공학관에 있어요. 멀티 허브도 괜찮으세요?')
message(cable, '3', '1', -8, '네! 1층 로비에서 받을 수 있을까요?')
message(cable, '3', '3', -5, '좋아요. 수업 끝나고 바로 내려갈게요.')
message(party, '', '2', -2, '9,800원 보냈어요. 확인 부탁드려요!')
users[1].chatReads = { 'party:': minutes(-16), 'cable:3': minutes(-8), 'camera:5': minutes(-62), 'dinner:': minutes(-1443) }
const alerts = [
  { id: 'payment', to: '1', pid: party.id, at: minutes(-2), text: '순살 간장치킨 한 마리 · 송금 내역을 확인해 주세요.' },
  { id: 'reply', to: '1', pid: cable.id, room: '3', at: minutes(-5), text: '발표용 USB-C HDMI 젠더 · 민준님의 새 메시지' },
  { id: 'offer', to: '1', pid: cable.id, at: minutes(-24), text: '서아님이 HDMI 젠더 대여를 제안했어요.' },
  { id: 'review', to: '1', pid: dinner.id, at: minutes(-1420), text: '토마토 파스타 두 그릇 · 새 후기가 도착했어요.' },
]

const proofs = new Map()
const model = transactionModel({ users, posts, messages, alerts, reports: [] }, {
  demo: true, admin: () => false,
  storeProof: (id, data) => proofs.set(id, new Blob([data], { type: 'image/jpeg' })),
})
let current = '1'
export async function proof(pid) {
  if (!proofs.has(pid) || !model.view(current).posts.some(p => p.id === pid && p.proof)) throw Error('proof')
  return URL.createObjectURL(proofs.get(pid))
}
export async function request(body) {
  let created
  if (body?.action === 'logout') {
    location.replace(location.pathname)
    return
  }
  if (body?.action === 'demo' && Object.hasOwn(users, body.user)) current = body.user
  else if (body) created = model.change(current, body)
  return { ...structuredClone(model.view(current)), backend: 'preview', created }
}
