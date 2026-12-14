import { randomUUID } from 'node:crypto'

// Each owner rotates their inventory when the availability window expires.
const owners = {
  npc21: ['공대 다람쥐','제1공학관 입구','꼼꼼한 공대생. 구성품과 사용 팁을 짧은 존댓말로 알려준다.',[
    ['학습용품','공학용 계산기','계산기 본체와 슬라이드 커버','각도 단위는 DEG로 맞춰 뒀어요.',500,'시간당',3000],
    ['전자기기','USB-C 멀티 허브','HDMI와 USB-A 단자 2개가 있는 허브','발표용 노트북 연결할 때 유용해요.',1000,'건당',0],
    ['공구','정밀 드라이버 세트','교체용 비트 24개와 손잡이','사용한 비트는 케이스에 넣어 주세요.',1000,'하루',2000],
  ]],
  npc22: ['비온뒤','학생회관 로비','말끝이 부드럽고 상대를 배려하는 말투.',[
    ['생활용품','넉넉한 장우산','남색 자동 장우산 한 개','두 명도 쓸 수 있어요. 물기만 털어서 돌려주세요.',0,'건당',0],
    ['캠핑·야외','잔디밭 피크닉 돗자리','방수 돗자리와 파우치','네 명까지 앉을 수 있어요.',0,'하루',0],
    ['의류·잡화','면접용 검정 넥타이','무지 넥타이 한 개','정장에 무난하게 어울려요.',0,'건당',0],
  ]],
  npc23: ['필름한컷','디자인문화관 앞','촬영 동아리원. 장비 얘기에 밝고 친근한 존댓말.',[
    ['촬영장비','스마트폰 삼각대','삼각대, 휴대폰 홀더, 리모컨','최대 높이는 150cm예요. 가로 세로 모두 가능해요.',1500,'하루',5000],
    ['촬영장비','미니 LED 조명','조명과 충전 케이블','색온도와 밝기를 조절할 수 있어요.',500,'시간당',3000],
    ['전자기기','발표용 무선 포인터','포인터와 USB 수신기','수신기는 본체 안에 있어요.',1000,'건당',2000],
  ]],
  npc24: ['오후한게임','체육관 정문','활발한 체대생. 짧고 경쾌하게 답한다.',[
    ['스포츠','배드민턴 라켓 두 자루','라켓 두 자루와 셔틀콕 두 개','공강에 가볍게 치기 좋아요.',1000,'건당',2000],
    ['스포츠','야외용 농구공','7호 농구공과 공 가방','바람 넣어 두었어요.',500,'시간당',0],
    ['게임·취미','보드게임 루미큐브','타일 106개와 받침대 4개','반납 전에 타일 개수만 확인해 주세요.',1000,'하루',2000],
  ]],
  npc25: ['충전중','학술정보관 입구','간결한 존댓말. 호환성과 반납 시간을 잘 챙긴다.',[
    ['전자기기','보조배터리 10000mAh','보조배터리와 C타입 케이블','완충해 뒀어요. 케이블도 함께 반납해 주세요.',500,'건당',1000],
    ['전자기기','노트북 충전기 65W','PD 충전기와 USB-C 케이블','노트북의 PD 지원 여부를 확인해 주세요.',1000,'하루',3000],
    ['전자기기','저소음 무선 마우스','마우스와 USB 수신기','도서관에서 쓰기 좋아요.',0,'건당',0],
  ]],
  npc26: ['도서관옆자리','학술정보관 로비','차분하고 다정한 존댓말. 책과 공부 얘기를 좋아한다.',[
    ['도서','미적분학 전공 교재','미적분학 상권 한 권','연필 필기가 조금 있어요. 추가 필기는 삼가 주세요.',1000,'하루',2000],
    ['학습용품','접이식 독서대','각도 조절 독서대','두꺼운 전공책도 잘 고정돼요.',0,'건당',0],
    ['악기','입문용 우쿨렐레','우쿨렐레와 튜너, 소프트 케이스','연습실에서 사용해 주세요.',2000,'하루',5000],
  ]],
}
export const lenderIds = Object.keys(owners)
export const lenderPersona = host => owners[host][2]
export function lenderSlot(host, now, previous) {
  const [npcName, place, , itemsByRound] = owners[host]
  const round = (previous?.round || 0) + 1
  const [category,title,items,body,price,period,deposit] = itemsByRound[(round-1) % itemsByRound.length]
  return { round, post: {
    id:host+'-'+randomUUID(), host, npcName, npc:true, npcLender:true, kind:'rent', lend:true,
    category, title, items, body, price, period, deposit, place, condition:'양호', photo:'Package',
    created:now, from:now, at:now+7*86400000, slots:[], stage:'open', revision:0,
    cap:2, members:[host], offers:[], checks:[], reviews:[], paid:{},
  }}
}

export function rentalTerms(stock, {at,end,place = stock.place}) {
  const unit = stock.period === '하루' ? 86400000 : stock.period === '시간당' ? 3600000 : Infinity
  const price = stock.price * Math.max(1, Math.ceil((end-at)/unit))
  return { at,end,place:place.trim(),price,deposit:stock.deposit,items:stock.items }
}
