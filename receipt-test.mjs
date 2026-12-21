import test from 'node:test'
import assert from 'node:assert/strict'
import { parseReceipt } from './public/receipt.js'

test('하단 결제 버튼의 취소선 원가와 즉시할인을 읽고 중간 할인가, 미선택 배달, 지연 보상을 제외한다', () => {
  const receipt = '배달비 0원\n최대 5,000원 쿠폰 보상\n한집배달 +1,490원\n윙콤보\n메뉴할인\n37,700원\n+ 메뉴 추가\n배달비 0원 + 6,000원 즉시할인 적용됨\n'
  for (const button of ['39,200원 33,200원 결제하기','39200원 33,200원 결제하기']) {
    assert.deepEqual(parseReceipt(receipt+button),{items:'윙콤보',subtotal:39200,delivery:0,discount:6000,total:33200,hasCheckoutPair:true})
  }
  const damaged = parseReceipt(receipt+'29.200 33,200원 결제하기')
  assert.equal(damaged.subtotal,undefined)
  assert.equal(damaged.total + damaged.discount - damaged.delivery,39200)
})

test('메뉴 수량과 두 열짜리 주문 내역을 읽고 할인 합계를 중복 계산하지 않는다', () => {
  assert.deepEqual(parseReceipt(`치즈피자 1개  15,000원
콜라 1개  2.000원
주문 금액 17,000 원
배달 팁 3,000원
쿠폰 할인 −1,000원
가게 할인 -1,000원
총 할인 금액 -2,000원
총 결제 금액 18,000원`), {
    items: '치즈피자 1개, 콜라 1개', subtotal: 17000, delivery: 3000, discount: 2000, total: 18000,
  })
})

test('다음 줄 가격, 무료 배달, 여러 할인과 천 단위 구분을 읽는다', () => {
  assert.deepEqual(parseReceipt(`치킨 × 1
20,000원
배달비 무료
쿠폰 -1,000원
가게할인 -500원
최종 결제금액
₩18,500`), {
    items: '치킨 × 1', subtotal: 20000, delivery: 0, discount: 1500, total: 18500,
  })
})

test('불완전한 인식 결과는 확인한 값만 남긴다', () => {
  assert.deepEqual(parseReceipt(''), {})
  assert.deepEqual(parseReceipt('피자 2개\n콜라 2,000원\n배달비 3,0008'), { items: '피자 2개, 콜라' })
  assert.deepEqual(parseReceipt('주문번호 123456\n주소 1001\n카드 1234\n합계 10,000원'), { total: 10000 })
  assert.deepEqual(parseReceipt('메뉴 합계 15,000원\n배달비 0원'), { subtotal: 15000, delivery: 0 })
})

test('장바구니 옵션과 혜택, 취소선 가격을 결제 예정액에 중복 반영하지 않는다', () => {
  const cart = `장바구니
세트B (식사2 + 탕수육)                  oO
가격 : 기본 (28,000원)
세트B : 짜장 곱배기 (1,500원)
29,500원
+ 메뉴 추가
배민클럽으로 총 6,500원 혜택을 받았어요
총 할인 금액 2,700원 할인
29,500원 32,200원 알뜰배달 주문하기`
  const expected = { items: '세트B (식사2 + 탕수육)', subtotal: 32200, discount: 2700, total: 29500 }
  assert.deepEqual(parseReceipt(cart), expected)
  assert.deepEqual(parseReceipt(cart.replace('32,200원 ', '_\n')),
    { items: expected.items, discount:2700, total:29500 })
  assert.deepEqual(parseReceipt(cart.replace('29,500원 32,200원', '26,800원')),
    { ...expected, subtotal: 29500, total: 26800 })
})

test('장바구니의 메뉴별 금액을 합하고 개인정보는 메뉴에서 제외한다', () => {
  assert.deepEqual(parseReceipt(`장바구니
주소 101호
가격 : 기본
15,000원
콜라
가격 : 기본
2,000원
메뉴 추가
17,000원
주문하기`), { items: '콜라', subtotal: 17000, total: 17000 })
})
