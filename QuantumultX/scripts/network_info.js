/**
 * Quantumult X 网络信息 & 节点纯净度综合版
 * 用法（添加到 [general] 下）：
 * event-interaction network-info-pure.js, tag=网络信息 𝕏, img-url=checkmark.shield.fill.system, enabled=true
 */

const NAME = 'network-info'

function httpGet(opt) {
  const o = { ...opt }
  if (o.params) {
    const qs = Object.entries(o.params)
      .filter(([, v]) => v != null && v !== '')
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('&')
    if (qs) o.url += (o.url.includes('?') ? '&' : '?') + qs
    delete o.params
  }
  return $task.fetch(o).then(r => ({ status: r.statusCode, body: r.body, headers: r.headers }))
}
function msg(title, subt, desc) { $notify(title, subt, desc); console.log(title, subt, desc) }
function log(...a) { console.log(a.join(' ')) }
function logErr(e) { console.log('❗️' + NAME + ', 错误!', e?.message || e) }
function done(result) { $done(result) }

let arg = {}
if (typeof $argument !== 'undefined') {
  for (const item of $argument.split('&')) {
    const i = item.indexOf('=')
    if (i > 0) {
      try { arg[item.slice(0, i)] = decodeURIComponent(item.slice(i + 1)) } catch (e) { arg[item.slice(0, i)] = item.slice(i + 1) }
    }
  }
}
if (typeof $environment !== 'undefined' && $environment?.executor === 'event-network') arg.TYPE = 'EVENT'
if (!isInteraction() && !isRequest()) arg.TYPE = 'EVENT'
if (isRequest()) arg = { ...arg, ...parseQueryString($request.url) }

const keyc = 'pin', keyd = 'gan'
const HEDGE_MS = 700
const UA_MAC = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }
const UA_IOS = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' }

let result = {}, proxy_policy = '', title = '', content = ''

!(async () => {
  let SSID = '', LAN = '', LAN_IPv4 = '', LAN_IPv6 = ''
  if (typeof $network !== 'undefined') {
    const v4 = $network?.v4?.primaryAddress, v6 = $network?.v6?.primaryAddress
    if (arg.SSID == 1) SSID = $network?.wifi?.ssid || ''
    if (v4 && arg.LAN == 1) LAN_IPv4 = v4
    if (v6 && arg.LAN == 1 && arg.IPv6 == 1) LAN_IPv6 = v6
  }
  LAN = (LAN_IPv4 || LAN_IPv6) ? ['LAN:', LAN_IPv4, maskIP(LAN_IPv6)].filter(Boolean).join(' ') + '\n\n' : ''
  SSID = SSID ? `SSID: ${SSID}\n\n` : ''

  const isIPv6Enable = arg.IPv6 == 1
  const entranceChain = (async () => {
    const { IP, POLICY } = await getEntranceInfo()
    if (!IP) return { POLICY, ENTRANCE_IP: '', info: null }
    const { IP: resolved } = await resolveDomain(IP)
    const ENTRANCE_IP = (resolved || IP).trim()
    const info = await Promise.all([getDirectInfo(ENTRANCE_IP), getProxyInfo(ENTRANCE_IP)])
    return { POLICY, ENTRANCE_IP, info }
  })()

  const directInfoP = getDirectRequestInfo()
  const proxyInfoP = getProxyInfo()
  const ippureP = getIPPure()

  const effectiveProxyP = proxyInfoP.then(async p => {
    if (p?.PROXY_IP) return p
    const pure = await ippureP
    if (!pure?.ip) return p || {}
    return {
      PROXY_IP: pure.ip,
      PROXY_ASN: pure.asn ? `AS${pure.asn}` : '',
      PROXY_INFO: simplifyAddr(
        fmtInfo(
          getflag(pure.countryCode),
          pure.countryName || pure.countryCode,
          pure.region,
          pure.city,
          pure.asOrganization,
          pure.asOrganization,
          pure.asn ? `AS${pure.asn}` : ''
        )
      ),
    }
  })

  const qualityP = effectiveProxyP.then(p => getQuality(p?.PROXY_IP, ippureP)).catch(() => '')
  const cnASNP = directInfoP.then(d => d?.CN_INFO?.includes('ASN:') ? '' : getASN(d?.CN_IP)).catch(() => '')

  const [directInfo, proxyInfo, directV6, proxyV6, entrance] = await Promise.all([
    directInfoP,
    effectiveProxyP,
    isIPv6Enable ? getDirectInfoIPv6() : Promise.resolve({}),
    isIPv6Enable ? getProxyInfoIPv6() : Promise.resolve({}),
    entranceChain,
  ])

  let { CN_IP = '', CN_INFO = '', CN_POLICY = '' } = directInfo || {}
  let { PROXY_IP = '', PROXY_INFO = '' } = proxyInfo || {}
  let PROXY_POLICY = entrance.POLICY || ''
  let ENTRANCE_IP = entrance.ENTRANCE_IP || ''
  let CN_IPv6 = directV6?.CN_IPv6 || ''
  let PROXY_IPv6 = proxyV6?.PROXY_IPv6 || ''

  let ENTRANCE = ''
  if (ENTRANCE_IP && ENTRANCE_IP !== PROXY_IP && entrance.info) {
    const [{ CN_INFO: E1 = '', isCN = false } = {}, { PROXY_INFO: E2 = '', PROXY_ASN = '' } = {}] = entrance.info
    const entranceASN = PROXY_ASN || (E1 && isCN ? await getASN(ENTRANCE_IP) : '')
    if (E1 && isCN) ENTRANCE = `入口 IP: ${maskIP(ENTRANCE_IP) || '-'}\n${maskAddr(insertASN(E1, entranceASN))}`
    if (E2) {
      const e2 = insertASN(E2, entranceASN)
      ENTRANCE = ENTRANCE
        ? `${ENTRANCE.replace(/^(.*?):/gim, '$11:')}\n${maskAddr(e2.replace(/^(.*?):/gim, '$12:'))}`
        : `入口 IP: ${maskIP(ENTRANCE_IP) || '-'}\n${maskAddr(e2)}`
    }
  }
  CN_INFO = insertASN(CN_INFO, await cnASNP)
  ENTRANCE = ENTRANCE ? `${ENTRANCE}\n\n` : ''

  CN_IPv6 = (CN_IPv6 && isIPv6(CN_IPv6) && isIPv6Enable) ? `\n${maskIP(CN_IPv6)}` : ''
  PROXY_IPv6 = (PROXY_IPv6 && isIPv6(PROXY_IPv6) && isIPv6Enable) ? `\n${maskIP(PROXY_IPv6)}` : ''
  CN_INFO = CN_INFO ? `\n${CN_INFO}` : ''
  const policy_prefix = '节点: '
  PROXY_POLICY = PROXY_POLICY === 'DIRECT'
    ? `${policy_prefix}直连`
    : (PROXY_POLICY ? `${policy_prefix}${maskAddr(PROXY_POLICY) || '-'}` : '')
  proxy_policy = PROXY_POLICY
  PROXY_INFO = PROXY_INFO ? `\n${PROXY_INFO}` : ''
  title = PROXY_POLICY || '网络信息 📶'
  const QUALITY = await qualityP
  content = `${SSID}${LAN}${CN_POLICY}本地 IP: ${maskIP(CN_IP) || '-'}${CN_IPv6}${maskAddr(CN_INFO)}\n\n${ENTRANCE}落地 IP: ${maskIP(PROXY_IP) || '-'}${PROXY_IPv6}${maskAddr(PROXY_INFO)}${QUALITY}`
  if (!isInteraction()) content += `\n执行时间: ${new Date().toTimeString().split(' ')[0]}`

  if (arg.TYPE === 'EVENT') {
    await notify(
      `🇨🇳 ${maskIP(CN_IP) || '-'} ✈️ ${maskIP(PROXY_IP) || '-'}`.replace(/\s+/g, ' ').trim(),
      `${maskAddr(CN_INFO.replace(/(位置|运营商).*?:/g, '').replace(/\n/g, ' '))}`.replace(/\s+/g, ' ').trim(),
      `${maskAddr(PROXY_INFO.replace(/(位置|运营商).*?:/g, '').replace(/\n/g, ' '))}${CN_IPv6 ? `\n🌐 ${CN_IPv6.replace(/\n+/g, '')}` : ''}${PROXY_IPv6 ? `\n🌐 ${PROXY_IPv6.replace(/\n+/g, '')}` : ''}${SSID ? `\n${SSID}` : '\n'}${LAN}`.replace(/\s+/g, ' ').trim()
    )
  } else {
    await notify('网络信息 📶', title, content)
  }
})()
  .catch(async e => {
    logErr(e)
    title = '⚠️'
    content = `${e?.message || e?.error || e}`
    await notify('网络信息 📶', title, content)
  })
  .finally(() => {
    if (isRequest()) {
      result = {
        response: {
          status: 200,
          body: JSON.stringify({ title, content }, null, 2),
          headers: { 'Content-Type': 'application/json; charset=UTF-8', 'Access-Control-Allow-Origin': '*' },
        },
      }
    } else {
      result = { title, content, ...arg }
    }
    if (isInteraction()) {
      done({
        title: proxy_policy ? proxy_policy.replace(/^节点:\s*/, '') : '网络信息 📶',
        htmlMessage: renderHtml(content),
      })
    } else {
      done(result)
    }
  })

function getTypeColor(text) {
  if (/^(家宽|住宅|政府|教育|手机|银行|军队|图书馆|组织)/.test(text)) return '#00a67d'
  if (/^(数据中心|CDN|代理|机房|搜索引擎|保留)/i.test(text)) return '#ff3b30'
  if (/^商业/.test(text)) return '#ff9500'
  return ''
}

function getRiskColor(text) {
  if (text.includes('极高风险')) return '#d63031'
  if (text.includes('高风险')) return '#ff3b30'
  if (text.includes('中风险')) return '#ff9500'
  if (text.includes('低风险')) return '#00a67d'
  return ''
}

function renderHtml(raw) {
  const lines = `\n${raw}`.split('\n').map(line => {
    const escaped = escapeHtml(line)
    let m

    // 区块头：本地 IP / 入口 IP / 落地 IP（仅竖条蓝色，文字默认黑色加粗）
    if ((m = escaped.match(/^(本地 IP|入口 IP\d?|落地 IP):\s*(.*)$/))) {
      return `<span style="color: #0a84ff; font-weight: bold">▌</span><span style="font-weight: bold">${m[1]}:</span> <span style="font-weight: bold">${m[2]}</span>`
    }

    // 区块头：纯净度综合
    if ((m = escaped.match(/^▌(.+)$/))) {
      return `<span style="color: #0a84ff; font-weight: bold">▌</span><span style="font-weight: bold">${m[1]}</span>`
    }

    // 类型行（左侧黑色加粗，右侧按住宅/机房着色）
    if ((m = escaped.match(/^类型:\s*(.*)$/))) {
      const color = getTypeColor(m[1])
      return `<span style="font-weight: bold">类型:</span> ${color ? `<span style="color: ${color}; font-weight: 600">${m[1]}</span>` : m[1]}`
    }

    // 多源属性行（来源名默认黑色，结果按属性着色）
    if ((m = escaped.match(/^属性:\s*(.*)$/))) {
      const parts = m[1].split(' / ').map(item => {
        const sub = item.match(/^(\S+)\s+(.+)$/)
        if (!sub) return item
        const color = getTypeColor(sub[2])
        return `${sub[1]} ${color ? `<span style="color: ${color}; font-weight: 600">${sub[2]}</span>` : sub[2]}`
      })
      return `<span style="font-weight: bold">属性:</span> ${parts.join(' / ')}`
    }

    // 综合风险行（左侧黑色加粗，右侧按风险等级着色）
    if ((m = escaped.match(/^综合:\s*(.*)$/))) {
      const color = getRiskColor(m[1])
      return `<span style="font-weight: bold">综合:</span> ${color ? `<span style="color: ${color}; font-weight: 600">${m[1]}</span>` : m[1]}`
    }

    // 各源评分明细行（圆点与右侧着色，来源名默认黑色加粗）
    if ((m = escaped.match(/^●\s+(IPPure|IP2Location|Scamalytics):\s*(.*)$/))) {
      const color = getRiskColor(m[2])
      return `<span style="color: ${color || '#8e8e93'}">●</span> <span style="font-weight: bold">${m[1]}:</span> <span style="color: ${color || 'inherit'}; font-weight: 600">${m[2]}</span>`
    }

    // 通用键值行（左侧默认黑色加粗，无高亮色）
    if ((m = escaped.match(/^(位置|运营商|组织|IPPure 出口|SSID|LAN|策略|节点|代理策略|执行时间|状态)(\d?):\s*(.*)$/))) {
      return `<span style="font-weight: bold">${m[1]}${m[2]}:</span> ${m[3]}`
    }

    return escaped
  })

  return `<div style="font-family: -apple-system; font-size: large; line-height: 1.45">${lines.join('<br/>')}</div>`
}

const delay = ms => new Promise(r => setTimeout(r, ms))

async function getIPPure() {
  const req = {
    ...getNodeOpt(),
    url: 'https://my.ippure.com/v1/info',
    headers: UA_IOS,
    timeout: 3.5,
  }
  for (let i = 0; i < 2; i++) {
    const body = parseBody(await http(req))
    if (body && body.ip) return body
  }
  return null
}

function getCompositeRiskLabel(score) {
  if (score <= 25) return '低风险 ✅'
  if (score <= 50) return '中风险 🟡'
  if (score <= 75) return '高风险 ⚠️'
  return '极高风险 ‼️'
}

async function getQuality(ip, ippureP) {
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null }
  const riskLine = (name, score, table) => {
    if (score === null || score === undefined) return ''
    const hit = table.find(([min]) => score >= min)
    return hit ? `● ${name}: ${score} · ${hit[1]}` : ''
  }

  let ipinfo = null, ip2 = null, scam = null, ipApiCom = null
  let ippure = null

  if (!ip || !isIPv4(ip)) {
    ippure = await ippureP.catch(() => null)
  } else {
    const p = encodeURIComponent(ip)
    const direct = { opts: { policy: 'DIRECT' }, timeout: 2 }
    const retry = async (fn, n = 2) => {
      for (let i = 0; i < n; i++) {
        const r = await fn().catch(() => null)
        if (r) return r
      }
      return null
    }
    const backend = db => retry(async () => {
      const r = await http({ url: `https://ipinfo.check.place/${p}?db=${db}`, headers: UA_MAC, timeout: 2 })
      const b = parseBody(r)
      return b && Object.keys(b).length ? b : null
    })
    const ip2FallbackP = http({ ...direct, url: `https://www.ip2location.io/${p}`, headers: UA_MAC }).then(r => {
      const html = r.body || ''
      const usage = html.match(/Usage\s*Type<\/label>\s*<p[^>]*>\s*\(([A-Z]+(?:\/[A-Z]+)*)\)/i)
      const fraud = html.match(/Fraud\s*Score<\/label>\s*<p[^>]*>\s*(\d+(?:\.\d+)?)/i)
      return (usage || fraud) ? { usage_type: usage?.[1]?.toUpperCase(), fraud_score: fraud ? Number(fraud[1]) : undefined } : null
    }).catch(() => null)
    const scamFallbackP = http({ ...getNodeOpt(), url: `https://scamalytics.com/ip/${p}`, headers: UA_MAC, timeout: 2 }).then(r => {
      const m = (r.body || '').match(/Fraud\s*Score\b[\s\S]*?(\d{1,3})/i)
      return m ? { scamalytics: { scamalytics_score: Number(m[1]) } } : null
    }).catch(() => null)

    const [ipinfoRes, ip2raw, ippureRes, scamRaw, ipApiRes] = await Promise.all([
      retry(() => http({ ...getNodeOpt(), url: `https://ipinfo.io/widget/demo/${p}`, headers: UA_MAC, timeout: 2 }).then(r => parseBody(r)?.data || null)),
      backend('ip2location'),
      ippureP.catch(() => null),
      backend('scamalytics'),
      http({ ...direct, url: `http://ip-api.com/json/${p}?fields=status,proxy,hosting,mobile`, headers: UA_MAC }).then(parseBody).catch(() => null),
    ])

    ipinfo = ipinfoRes
    ippure = ippureRes
    ipApiCom = ipApiRes

    ip2 = ip2raw
    if (!ip2?.usage_type && ip2?.fraud_score === undefined) {
      ip2 = await Promise.race([ip2FallbackP, delay(1500).then(() => null)])
    }
    scam = scamRaw
    if (scam?.scamalytics?.scamalytics_score === undefined && scam?.scamalytics_score === undefined) {
      scam = await Promise.race([scamFallbackP, delay(1500).then(() => null)])
    }
  }

  const lines = []

  // 仅当 IPPure 检测到的出口 IP 与落地 IP 不同时额外提示
  if (ippure?.ip && ip && ippure.ip !== ip) {
    lines.push(`IPPure 出口: ${maskIP(ippure.ip)}`)
  }

  // 1. 节点类型（优先 IPPure 的住宅/数据中心 + 原生/广播）
  if (ippure) {
    const baseType = ippure.isResidential ? '住宅网络 🏠' : '数据中心 🏢'
    const broadcastTag = typeof ippure.isBroadcast === 'boolean'
      ? (ippure.isBroadcast ? ' · 广播 IP' : ' · 原生 IP')
      : ''
    lines.push(`类型: ${baseType}${broadcastTag}`)
  }

  // 2. 多源属性（精简合并为一行）
  const typeMap = {
    ISP: '家宽', RES: '住宅', RESIDENTIAL: '住宅', COM: '商业', BUSINESS: '商业', COMMERCIAL: '商业',
    DCH: '机房', HOSTING: '机房', MOB: '手机', MOBILE: '手机', CDN: 'CDN', EDU: '教育', GOV: '政府',
    ORG: '组织', BANKING: '银行', MIL: '军队', LIB: '图书馆', RSV: '保留', SES: '搜索引擎',
  }
  const shortType = t => {
    if (!t) return ''
    const key = String(t).trim().split('/')[0].trim().toUpperCase()
    return typeMap[key] || String(t).trim()
  }
  const ipApiType = ipApiCom?.status === 'success'
    ? (ipApiCom.hosting ? '机房' : ipApiCom.mobile ? '手机' : ipApiCom.proxy ? '代理' : '家宽')
    : ''
  const attrs = [
    ['IPinfo', shortType(ipinfo?.asn?.type)],
    ['IP2Location', shortType(ip2?.usage_type)],
    ['ip-api', ipApiType],
  ]
    .filter(([, t]) => t)
    .map(([n, t]) => `${n} ${t}`)
  if (attrs.length) {
    lines.push(`属性: ${attrs.join(' / ')}`)
  }

  // 3. 加权综合评分（IPPure 45% + IP2Location 35% + Scamalytics 20%）
  const ippureScore = num(ippure?.fraudScore)
  const ip2Score = num(ip2?.fraud_score)
  const scamScore = num(scam?.scamalytics?.scamalytics_score ?? scam?.scamalytics_score)

  const weightedEntries = [
    [ippureScore, 0.45],
    [ip2Score, 0.35],
    [scamScore, 0.20],
  ].filter(([s]) => s !== null)

  if (weightedEntries.length) {
    const totalW = weightedEntries.reduce((acc, [, w]) => acc + w, 0)
    const composite = Math.round(weightedEntries.reduce((acc, [s, w]) => acc + s * w, 0) / totalW)
    lines.push(`综合: ${composite} 分 · ${getCompositeRiskLabel(composite)}`)
  }

  // 4. 各平台评分明细（无重复）
  const risks = [
    riskLine('IPPure', ippureScore, [[76, '极高风险'], [51, '高风险'], [26, '中风险'], [0, '低风险']]),
    riskLine('IP2Location', ip2Score, [[66, '高风险'], [33, '中风险'], [0, '低风险']]),
    riskLine('Scamalytics', scamScore, [[90, '极高风险'], [60, '高风险'], [20, '中风险'], [0, '低风险']]),
  ].filter(Boolean)

  if (risks.length) {
    lines.push(...risks)
  }

  return lines.length ? `\n\n▌纯净度综合\n${lines.join('\n')}` : ''
}

function hedge(primary, backups, valid) {
  return new Promise(resolve => {
    const fns = [primary, ...backups]
    const timers = []
    let done = false, launched = 0, finished = 0
    const launchNext = () => {
      if (done || launched >= fns.length) return
      const fn = fns[launched++]
      const timer = setTimeout(launchNext, HEDGE_MS)
      timers.push(timer)
      Promise.resolve().then(fn).then(r => {
        finished++
        if (done) return
        if (valid(r)) { done = true; timers.forEach(clearTimeout); resolve(r) }
        else if (finished === fns.length) { done = true; timers.forEach(clearTimeout); resolve(r || {}) }
        else if (launched === finished) { clearTimeout(timer); launchNext() }
      }).catch(() => {
        finished++
        if (done) return
        if (finished === fns.length) { done = true; timers.forEach(clearTimeout); resolve({}) }
        else if (launched === finished) { clearTimeout(timer); launchNext() }
      })
    }
    launchNext()
  })
}

async function getEntranceInfo() {
  let IP = '', POLICY = ''
  try {
    if (isInteraction()) {
      const nodeName = $environment.params
      const { ret, error } = await $configuration.sendMessage({ action: 'get_server_description', content: nodeName })
      if (error) throw new Error(error)
      IP = Object.values(ret)[0].match(/.+?\s*?=\s*?(.+?):\d+\s*?,.+/)?.[1] || ''
      POLICY = nodeName
    }
  } catch (e) { logErr(`获取入口信息错误: ${e.message || e}`) }
  return { IP, POLICY }
}

async function getDirectRequestInfo() {
  const { CN_IP, CN_INFO } = await getDirectInfo()
  return { CN_IP, CN_INFO, CN_POLICY: '' }
}

const asnCache = {}
function getASN(ip) {
  if (!ip) return Promise.resolve('')
  if (!asnCache[ip]) asnCache[ip] = (async () => {
    try {
      const body = parseBody(await http({ url: `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=as`, headers: UA_MAC }))
      return body?.as || ''
    } catch (e) { return '' }
  })()
  return asnCache[ip]
}
function insertASN(info, asn) {
  if (!asn) return info
  if (!info) return `运营商: ${asn}`
  if (info.includes(asn.split(' ')[0])) return info
  return info.replace(/运营商:\s*(?:-\s*)?/, `运营商: ${asn} `)
}

function parseBody(res) { try { return typeof res.body === 'string' ? JSON.parse(res.body || '{}') : res.body } catch (e) { return {} } }
function fmtInfo(flag, country, region, city, isp, org, asn) {
  if (!country && !region && !city && !isp && !asn) return ''
  return [
    (country || region || city) ? ['位置:', flag, (country || '').replace(/\s*中国\s*/, ''), region, city].filter(Boolean).join(' ') : undefined,
    ['运营商:', asn, isp].filter(Boolean).join(' ') === '运营商:' ? '运营商: -' : ['运营商:', asn, isp].filter(Boolean).join(' '),
    arg.ORG == 1 ? ['组织:', org || '-'].join(' ') : undefined,
  ].filter(Boolean).join('\n')
}

async function getDirectInfo(ip) {
  const main = async () => {
    const body = parseBody(await http({ url: `https://rmb.${keyc}${keyd}.com.cn/itam/mas/linden/ip/request`, params: { ip }, headers: UA_MAC }))
    const cc = body?.data?.countryIsoCode
    return {
      CN_IP: ip || body?.data?.ip || '',
      isCN: cc === 'CN',
      CN_INFO: simplifyAddr(fmtInfo(getflag(cc), body?.data?.country, body?.data?.region, body?.data?.city, body?.data?.isp, body?.data?.org)),
    }
  }
  if (ip) { try { return await main() } catch (e) { return { CN_IP: ip, CN_INFO: '', isCN: false } } }
  const ipip = async () => {
    const body = parseBody(await http({ url: 'https://myip.ipip.net/json', headers: UA_MAC }))
    const loc = body?.data?.location || []
    return {
      CN_IP: body?.data?.ip || '',
      isCN: loc[0] === '中国',
      CN_INFO: simplifyAddr(fmtInfo(getflag(loc[0] === '中国' ? 'CN' : ''), loc[0], loc[1], loc[2], loc[4])),
    }
  }
  const bili = async () => {
    const body = parseBody(await http({ url: 'https://api.bilibili.com/x/web-interface/zone', headers: UA_MAC }))
    const d = body?.data || {}
    return {
      CN_IP: d.addr || '',
      isCN: d.country === '中国',
      CN_INFO: simplifyAddr(fmtInfo(getflag(d.country === '中国' ? 'CN' : ''), d.country, d.province, d.city, d.isp)),
    }
  }
  return hedge(main, [ipip, bili], r => r && r.CN_IP)
}

async function getProxyInfo(ip) {
  const main = async () => {
    const p = ip ? `/${encodeURIComponent(ip)}` : ''
    const body = parseBody(await http({
      ...(ip ? {} : getNodeOpt()),
      url: `http://ip-api.com/json${p}?lang=zh-CN`,
      headers: { 'User-Agent': 'Mozilla/5.0 (iPhone CPU iPhone OS 13_2_3 like Mac OS X)' },
    }))
    return {
      PROXY_IP: ip || body?.query || '',
      PROXY_ASN: body?.as || '',
      PROXY_INFO: simplifyAddr(fmtInfo(getflag(body?.countryCode), body?.country, body?.regionName?.split(/\s+or\s+/)[0], body?.city, body?.isp || body?.org || body?.as, body?.org, body?.as)),
    }
  }
  if (ip) { try { return await main() } catch (e) { return { PROXY_IP: ip, PROXY_INFO: '' } } }
  const ipsb = async () => {
    const body = parseBody(await http({ ...getNodeOpt(), url: 'https://api-ipv4.ip.sb/geoip', headers: UA_MAC }))
    return {
      PROXY_IP: body?.ip || '',
      PROXY_INFO: simplifyAddr(fmtInfo(getflag(body?.country_code), body?.country, body?.region, body?.city, body?.isp || body?.organization, body?.organization, body?.asn ? `AS${body.asn}` : '')),
    }
  }
  return hedge(main, [ipsb], r => r && r.PROXY_IP)
}

async function getDirectInfoIPv6() {
  const a = async () => ({ CN_IPv6: ((await http({ url: 'https://ipv6.ddnspod.com', headers: UA_MAC }))?.body || '').trim() })
  const b = async () => ({ CN_IPv6: ((await http({ url: 'https://api6.ipify.org', headers: UA_MAC }))?.body || '').trim() })
  return hedge(a, [b], r => r && isIPv6(r.CN_IPv6))
}

async function getProxyInfoIPv6(ip) {
  const a = async () => ({ PROXY_IPv6: ((await http({ ...(ip ? {} : getNodeOpt()), url: 'https://api-ipv6.ip.sb/ip', headers: UA_MAC }))?.body || '').trim() })
  const b = async () => ({ PROXY_IPv6: ((await http({ ...(ip ? {} : getNodeOpt()), url: 'https://api6.ipify.org', headers: UA_MAC }))?.body || '').trim() })
  return hedge(a, [b], r => r && isIPv6(r.PROXY_IPv6))
}

async function http(opt = {}) {
  const timeoutMs = parseFloat(opt.timeout || arg.TIMEOUT || 2.5) * 1000
  let timer = null
  try {
    return await Promise.race([
      httpGet(opt),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('HTTP TIMEOUT')), timeoutMs) }),
    ])
  } catch (err) {
    logErr(`HTTP请求超时或失败: ${opt.url}`)
    return { body: '' }
  } finally { if (timer) clearTimeout(timer) }
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
function simplifyAddr(addr) {
  if (!addr) return ''
  return addr.split(/\n/).map(i => Array.from(new Set(i.split(/\s+/))).join(' ')).join('\n')
}
function maskAddr(addr) {
  if (!addr || arg.MASK != 1) return addr
  const parts = addr.split(' ')
  return parts.length >= 3
    ? [parts[0], '*', parts[parts.length - 1]].join(' ')
    : addr.substring(0, Math.floor(addr.length / 3)) + '*'.repeat(Math.floor(addr.length / 3)) + addr.substring(2 * Math.floor(addr.length / 3))
}
function maskIP(ip) {
  if (!ip || arg.MASK != 1) return ip
  return ip.includes('.')
    ? [...ip.split('.').slice(0, 2), '*', '*'].join('.')
    : [...ip.split(':').slice(0, 4), '*', '*', '*', '*'].join(':')
}
function getflag(e) {
  if (!e || arg.FLAG == 0) return ''
  e = e.toUpperCase()
  if (e === 'UK') e = 'GB'
  if (e === 'TW') e = 'CN'
  try { return String.fromCodePoint(...e.toUpperCase().split('').map(c => 127397 + c.charCodeAt(0))) } catch (err) { return '' }
}
function parseQueryString(url) {
  if (!url || !url.includes('?')) return {}
  const out = {}
  for (const pair of url.split('?')[1].split('&')) {
    const i = pair.indexOf('=')
    if (i < 0) continue
    try { out[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1)) } catch (e) {}
  }
  return out
}

async function resolveDomain(domain) {
  domain = (domain || '').trim()
  if (isIPv4(domain)) return { IP: domain }
  if (isIPv6(domain)) return { IP: domain }
  try {
    const resp = await http({ url: `http://223.6.6.6/resolve?name=${domain}&type=A&short=1` })
    const answers = JSON.parse(resp.body || '[]')
    if (answers.length) return { IP: answers[answers.length - 1] }
  } catch (e) {}
  try {
    const resp = await http({ url: `http://223.6.6.6/resolve?name=${domain}&type=AAAA&short=1` })
    const answers = JSON.parse(resp.body || '[]')
    return { IP: answers[answers.length - 1] }
  } catch (e) { return { IP: '' } }
}

const IPV4_REGEX = /^((25[0-5]|(2[0-4]|1\d|[1-9]|)\d)(\.(?!$)|$)){4}$/
const IPV6_REGEX = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/
function isIPv4(ip) { return IPV4_REGEX.test(ip) }
function isIPv6(ip) { return IPV6_REGEX.test(ip) }

function isRequest() { return typeof $request !== 'undefined' }
function isInteraction() { return typeof $environment !== 'undefined' && $environment?.executor === 'event-interaction' }
function getNodeOpt() { return isInteraction() ? { opts: { policy: $environment.params } } : {} }
async function notify(title, subt, desc, opts) {
  if (arg.TYPE === 'EVENT' || arg.notify == 1) msg(title, subt, desc, opts)
  else log('ℹ️', title, subt, desc)
}
