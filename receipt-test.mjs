import test from 'node:test'
import assert from 'node:assert/strict'
import { parseReceipt } from './public/receipt.js'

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
