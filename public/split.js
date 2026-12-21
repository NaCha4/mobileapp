// Integer won only. Any rounding difference belongs to the host.
export const total = p => +p.subtotal + +p.delivery - +p.discount
export const sum = xs => xs.reduce((a,b)=>a+b,0)
export function even(n,k) {
  return Array.from({length:k},(_,i)=>Math.floor(n/k)+(i ? 0 : n%k))
}
export const valid = (xs,k,n) => Array.isArray(xs) && xs.length===k &&
  xs.every(x=>Number.isSafeInteger(x) && x>=0 && x<=n) && sum(xs)===n
export function distribute(n,weights) {
  const divisor = sum(weights)
  if (!divisor) return even(n, weights.length)
  const parts = weights.map(x=>Math.floor(n*x/divisor))
  let rest = n-sum(parts)
  const order = weights.map((x,i)=>({i,r:n*x%divisor})).sort((a,b)=>b.r-a.r)
  for (const {i} of order) if (rest-- > 0) parts[i]++
  return parts
}
// The first line stays readable on older clients and precedes side-food terms.
const header = /^【정산 (협의 후 결정|개별 [0-9]+(?: · [0-9]+){1,7}원)】(?:\n|$)/
export function encode(body, mode, amounts) {
  if (/^【정산/.test(body.trim())) throw Error('설명 첫 줄의 정산 표시는 지워 주세요.')
  if (!mode || mode==='even') return body
  return '【정산 '+(mode==='ask'?'협의 후 결정':'개별 '+amounts.join(' · ')+'원')+'】'+(body?'\n'+body:'')
}
export function plan(p) {
  const body=p.body||'', m=header.exec(body)
  if (!m || p.npc) return {mode:'even',body,amounts:even(total(p),p.cap)}
  const amounts=m[1].startsWith('개별') ? m[1].slice(3,-1).split(' · ').map(Number) : null
  return {mode:valid(amounts,p.cap,total(p))?'fixed':'ask',body:body.slice(m[0].length),amounts:valid(amounts,p.cap,total(p))?amounts:null}
}
const key = (epoch,seq)=>'bill-'+epoch+'-'+seq
const fail = message=>{throw Object.assign(Error(message),{status:409})}
const stale = '정산 조건이 바뀌었어요. 최신 내용을 확인해 주세요.'
// Chat documents are create-only. Each step takes exactly one document ID,
// including the lock written in the same batch as the first payment.
export function settlement(p, messages) {
  const initial=plan(p)
  const log=new Map(), joins=[]
  for(const m of messages) {
    if(m.pid!==p.id || m.room!=='') continue
    if(m.event==='join') joins.push(m)
    if(m.id?.startsWith('bill-')) log.set(m.id,m)
  }
  const epoch=joins.reduce((latest,m)=>m.stage==='pay' && m.revision<=p.revision ?
    Math.max(latest,m.revision) : latest,0)
  const changed=joins.length>=p.cap && initial.mode==='fixed'
  const s={mode:initial.mode, amounts:changed ? null : initial.amounts, changed, epoch, seq:0, pending:null, locked:false}
  if(p.stage==='open' || p.members.length!==p.cap) return s
  // A delayed membership event must never expose stale amounts to a new roster.
  if((!epoch && initial.mode!=='even') || (p.action==='join' && p.revision!==epoch)) {
    s.amounts=null
    s.locked=true
    return s
  }
  for(let i=0;i<log.size;i++) {
    const m=log.get(key(epoch,i))
    if(!m || !p.members.includes(m.from)) break
    const [line,...note]=(m.text||'').split('\n')
    if(line.startsWith('정산 제안 · ')) {
      const amounts=line.slice('정산 제안 · '.length).split(' / ').map(Number)
      if(!valid(amounts,p.cap,total(p))) break
      s.pending={amounts, by:m.from, yes:[m.from], reason:note.join(' '), id:m.id}
    } else if(line==='정산 거절' && s.pending) s.pending=null
    else if(line==='정산 동의' && s.pending && !s.pending.yes.includes(m.from)) {
      s.pending.yes.push(m.from)
      if(s.pending.yes.length===p.cap) {
        s.amounts=s.pending.amounts
        s.mode='fixed'
        s.pending=null
        s.changed=false
      }
    } else if(line==='정산 잠금' && s.amounts && !s.pending) {
      s.locked=true
      break
    } else break
    s.seq++
  }
  s.locked ||= !!Object.keys(p.paid||{}).length || (!!epoch && p.revision>epoch)
  return s
}
export function entry(p,s,u,b) {
  if(!s.epoch || !p.members.includes(u) || p.stage!=='pay' || s.locked ||
    b.seq!==s.seq || b.epoch!==s.epoch) fail(stale)
  let text
  if(b.action==='sent' && s.amounts && !s.pending) text='정산 잠금'
  else if(b.action==='proposeSplit') {
    if(!valid(b.amounts,p.cap,total(p))) fail('각자 부담금의 합계를 주문 총액과 맞춰 주세요.')
    const reason=String(b.reason||'').trim().replace(/\s+/g,' ').slice(0,100)
    const previous=s.amounts ? '기존 '+s.amounts.join(' / ')+'원' : '기존 금액 미정'
    text='정산 제안 · '+b.amounts.join(' / ')+'\n'+previous+(reason?'\n'+reason:'')
  } else if(b.action==='approveSplit' && s.pending && !s.pending.yes.includes(u)) text='정산 동의'
  else if(b.action==='declineSplit' && s.pending) text='정산 거절'
  else fail(stale)
  return {id:key(s.epoch,s.seq),from:u,pid:p.id,host:p.host,room:'',at:Date.now(),text}
}
export function due(p,u) {
  const s=p.split
  if(!s) return p.price
  if(!s.amounts || s.pending) return null
  if(p.stage==='refund' && p.host===u)
    return sum(p.members.map((id,i)=>p.paid[id]?s.amounts[i]:0))
  return s.amounts[p.members.indexOf(u)]
}

// NPC conversations are private simulations. Only host and visitor trade
// portions; virtual companions keep the original per-person amount.
export function npcRequest(mine,reason) {
  return '정산 제안 · 제가 '+mine+'원 부담하고 같이 주문할게요.'+(reason.trim()?' '+reason.trim():'')
}
export function npcQuote(p,line) {
  const match=/^정산 제안 · 제가 (\d+)원 부담하고 같이 주문할게요\./.exec(line)
  if(!p.npc || p.kind!=='food') return null
  const requested=match ? Number(match[1]) : offeredWon(line)
  const pair=p.price*2
  if(!Number.isSafeInteger(requested) || requested<0 || requested>pair) return null
  const mine=Math.max(requested,Math.ceil(p.price*.75))
  return {mine,host:pair-mine, counter:mine!==requested}
}

// Only recognize explicit first-person payment proposals, not a price inquiry.
export function offeredWon(text) {
  const match=/(?:제가|저는|나는|내가|전 )[^\n\d]{0,40}?(?:(\d[\d,]*)\s*(만|천)?|(만|천))\s*원(?:만|을|으로)?\s*(?:내도|낼게|내면|내고|부담하|부담할|보내도|보낼게)/.exec(text)
  if(!match) return null
  const unit=match[2]||match[3]
  const amount=Number((match[1]||'1').replaceAll(',',''))*(unit==='만'?10000:unit==='천'?1000:1)
  return Number.isSafeInteger(amount)?amount:null
}
