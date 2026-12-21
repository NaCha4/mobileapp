// Process the order screenshot locally. Only return fields used by the food form.
const price = /(?:[₩￦]\s*)?(\d{1,3}(?:[,.]\d{3})+|\d{1,8})\s*(?:원|₩)?$/
const privateLine = /전화|연락처|주소|요청|번호|계좌|카드|승인|매장|사업자|대표자|고객|주문자|수령인|배달지|공동현관|비밀번호|@|https?:|0\d{1,2}-\d{3,4}-/
const quantity = /(?:\d+\s*(?:개|세트|인분)|[xX×]\s*\d+)$/

function field(label) {
  if (/할인전(?:총|결제)|^정상총액/.test(label)) return 'beforeDiscountTotal'
  if (/할인전|^정가|^정상가/.test(label)) return 'subtotal'
  if (/할인후|할인적용후|최종결제/.test(label)) return 'total'
  if (/할인|쿠폰|포인트사용/.test(label)) return 'discount'
  if (/배달비|배달팁|배송비|배달료|배달요금|배달금액|^배달$/.test(label)) return 'delivery'
  if (/결제|지불|최종|총액|총합계|총주문합계/.test(label)) return 'total'
  if (/^(?:총)?(?:메뉴|음식|상품|주문|제품)(?:금액|금맥|가격|합계|총액|소계)|^소계/.test(label)) return 'subtotal'
  if (/^(?:총|합계|총금액)$/.test(label)) return 'total'
}

// Read the checkout button separately from menu sale prices, delivery choices and compensation offers.
function checkoutBill(rows) {
  const lines = rows.map(s => s.replace(/\s/g,''))
  const end = lines.findLastIndex(s => s.includes('결제하기'))
  if (end < 0) return
  const banner = lines.slice(Math.max(0,end-4),end+1).findLast(s =>
    /즉시할인|할인적용됨/.test(s) && !/예상|보상|최대|적립/.test(s))
  const won = /(\d{1,3}(?:[,.]\d{3})+|\d{1,8})원/g
  const amount = s => Number(s.replace(/[,.]/g,''))
  const button = lines[end].split('결제하기')[0]
  const amounts = [...(button || lines[end-1] || '').matchAll(won)].map(m => amount(m[1]))
  const total = amounts.at(-1)
  if (!total || total > 10000000 || (!banner && amounts.length !== 2)) return
  const fee = banner?.match(/배달(?:비|팁)([\d,.]+)원/)
  const delivery = fee ? amount(fee[1]) : lines.some(s => /배달비0원|무료배달/.test(s)) ? 0 : undefined
  const applied = banner?.match(/([\d,.]+)원(?:즉시)?할인/)
  const gross = amounts.length === 2 && amounts[0] > total && amounts[0] <= 10000000 ? amounts[0] : undefined
  const discount = applied ? amount(applied[1]) : gross && gross-total
  if (!discount || discount > 10000000) return
  const result = {total,discount}
  if (delivery != null) result.delivery = delivery
  // A damaged strike-through cannot independently verify the amount. Leave it for the form to infer.
  if (gross && gross > (delivery || 0)) {
    result.subtotal = gross - (delivery || 0)
    result.hasCheckoutPair = true
  }
  const badge = lines.lastIndexOf('메뉴할인',end)
  if (badge > 0) {
    let i = badge-1
    while (i > 0 && /[+()]|제공|옵션/.test(lines[i])) i--
    if (i >= 0 && !privateLine.test(lines[i]) && /[가-힣]/.test(lines[i]) &&
        !/배달|할인|적립|보상|원$|점$/.test(lines[i])) result.items = rows[i].trim().slice(0,250)
  }
  return result
}

// Cart screens show each configured item's price on its own line and repeat
// the payable amount beside the order button. Benefits may already be applied.
function parseCart(lines) {
  const divider = lines.findIndex(line => /^\+?\s*메뉴\s*추가$/.test(line))
  if (divider < 1 || !lines.some(line => /장바구니/.test(line))) return
  const checkout = lines.findIndex((line, i) => i > divider && /주문하기/.test(line))
  if (checkout < 0) return
  const summary = lines.slice(divider + 1, checkout + 1)
  const amounts = summary.filter(line => /^\d[\d,.]*\s*원/.test(line) && !/할인|혜택|적립/.test(line))
    .flatMap(line => [...line.matchAll(/(\d{1,3}(?:[,.]\d{3})+|\d{3,8})\s*원/g)]
      .map(m => Number(m[1].replace(/[,.]/g, ''))))
  if (!amounts.length) return
  const total = amounts.length === 2 ? Math.min(...amounts) : amounts.at(-1)
  const items = []
  let subtotal = 0
  for (let i = 0; i < divider; i++) {
    const amount = lines[i].match(/^(\d{1,3}(?:[,.]\d{3})+|\d{3,8})\s*원$/)
    if (amount) subtotal += Number(amount[1].replace(/[,.]/g, ''))
    if (!i || !/^가격\s*:/.test(lines[i])) continue
    const title = lines[i - 1].split(/\s{3,}/)[0]
    if (/[가-힣a-z]/i.test(title) && !privateLine.test(title.replace(/\s/g, '')))
      items.push(title)
  }
  if (!total || total > 10000000 || !subtotal || subtotal > 10000000) return {}
  const fees = parseReceipt(summary.filter(line => /배달비|배달팁|할인|쿠폰/.test(line) &&
    !/혜택|적립|예상|사용 가능|주문하기/.test(line)).join('\n'))
  const {delivery=0,discount=0} = fees
  // A second, crossed-out checkout price is gross, not another charge.
  const gross = amounts.find(n => n > total && n - total === discount)
  if (subtotal + delivery === total && discount)
    subtotal = gross ? gross - delivery : undefined
  return { ...(items.length && { items: items.join(', ').slice(0, 250) }), ...(subtotal && {subtotal}), total,
    ...(fees.delivery != null && {delivery}), ...(discount && {discount}) }
}

export function parseReceipt(text) {
  const result = {}, items = []
  let sum = 0, discounts = 0, discountTotal, unpriced = false
  const rows = text.normalize('NFKC').split(/\r?\n/).map((line) =>
    line.trim().replace(/(\d)\s*([,.])\s*(?=\d)/g, '$1$2'),
  ).filter(Boolean)
  const cart = checkoutBill(rows) || parseCart(rows)
  if (cart) return cart
  const lines = rows.map(line => line.replace(/\s+/g, ' '))
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    const compact = line.replace(/\s/g, '')
    if (privateLine.test(compact) || /예상혜택|적립예정|사용가능쿠폰|최대할인/.test(compact)) continue
    line = line.replace(/원\s*할인(?:\s*적용(?:됨)?)?$/, '원')
    // Some layouts put the amount just below the label.
    if ((quantity.test(line) || (field(compact) && !price.test(line))) &&
        /^[₩+\-−\d][\d.,\s원]*$/.test(lines[i + 1] || ''))
      line += ' ' + lines[++i]
    const match = line.match(price)
    // Don't turn a malformed price such as 3,0008 into a separate 8-won charge.
    if (match && /[\d,.]$/.test(line.slice(0, match.index))) continue
    const label = (match ? line.slice(0, match.index) : line).replace(/[\s:₩+\-−]+$/, '')
    const key = label.replace(/\s/g, '')
    if (!key) continue
    const type = field(key)
    if (type === 'delivery' && /무료/.test(key)) {
      result.delivery = 0
      continue
    }
    if (!match || (!type && !/[원₩,.]/.test(match[0]) && match[1].length < 3)) {
      if (!type && quantity.test(line) && /[가-힣a-z]/i.test(line)) {
        items.push(line)
        unpriced = true
      }
      continue
    }
    const value = Number(match[1].replace(/[,.]/g, ''))
    if (value > 10000000 || (!value && (type === 'total' || type === 'subtotal'))) continue
    if (type === 'discount') {
      if (/^(?:총|할인(?:금액|합계)?$)|할인합계/.test(key)) discountTotal = value
      else discounts += value
    } else if (type) {
      result[type] = value
    } else if (value > 0 && /[가-힣a-z]/i.test(label) &&
      !/적립|부가세|과세|공급가|수수료|최소주문|주문내역|주문일|잔액|혜택|현금|거스름|포인트|^총/.test(key)) {
      items.push(label)
      sum += value
    }
  }
  if (discountTotal !== undefined || discounts) result.discount = discountTotal ?? discounts
  const gross = result.beforeDiscountTotal
  delete result.beforeDiscountTotal
  if (gross > (result.delivery || 0)) result.subtotal ??= gross - (result.delivery || 0)
  if (gross > result.total) result.discount ??= gross - result.total
  if (items.length) result.items = items.join(', ').slice(0, 250)
  if (sum && !unpriced && sum <= 10000000) result.subtotal ??= sum
  return result
}

async function prepareReceipt(file) {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  try {
    const { width, height } = image
    // Enlarge small type without overallocating memory for long screenshots.
    const scale = Math.min(2.5, Math.max(1, 1100 / width), 4096 / Math.max(width, height),
      Math.sqrt(4000000 / (width * height)))
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const pixels = frame.data
    let brightness = 0, colored = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (i > pixels.length * .9 && Math.max(pixels[i],pixels[i+1],pixels[i+2]) -
          Math.min(pixels[i],pixels[i+1],pixels[i+2]) > 90) colored++
      pixels[i] = (pixels[i] * 3 + pixels[i + 1] * 6 + pixels[i + 2]) / 10
      brightness += pixels[i]
    }
    const dark = brightness < 128 * canvas.width * canvas.height
    // Preserve light gray prices and separate white lettering from a colored checkout bar.
    const checkoutBar = !dark && colored > canvas.width * canvas.height * .035
    for (let i = 0; i < pixels.length; i += 4) {
      const gray = dark ? 255 - pixels[i] : pixels[i]
      pixels[i] = pixels[i + 1] = pixels[i + 2] = checkoutBar ? (gray-185)*10 : (gray - 128) * 1.5 + 128
    }
    ctx.putImageData(frame, 0, 0)
    return canvas
  } finally {
    image.close()
  }
}

export async function recognizeReceipt(file, findSides) {
  if (!window.Tesseract)
    await new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = './vendor/tesseract.js'
      s.onload = resolve
      s.onerror = reject
      document.head.append(s)
    })
  const image = await prepareReceipt(file)
  const dir = new URL('./vendor/', location.href).href
  const worker = await Tesseract.createWorker('kor+eng', 1, {
    workerPath: dir + 'worker.min.js',
    corePath: dir + 'tesseract-core-lstm.wasm.js',
    langPath: dir,
    workerBlobURL: false,
  })
  try {
    // Read each row as a unit so right-aligned prices stay with their labels.
    await worker.setParameters({ tessedit_pageseg_mode: '6', user_defined_dpi: '300', preserve_interword_spaces: '1' })
    const { data } = await worker.recognize(image)
    const result = parseReceipt(data.text)
    // Zero-price components and option rows are often absent from the priced menu.
    if (findSides && Object.keys(result).length) {
      const lines = data.text.split(/\r?\n/).filter(line => !privateLine.test(line.replace(/\s/g, '')))
      result.sideItems = [...new Set(lines.flatMap(line => findSides(line)))]
    }
    return result
  } finally {
    await worker.terminate()
  }
}
