/**
 * Quantumult X Google 送中检测（单节点/策略组通用，只检测不切换）
 * 挂载方式：event-interaction google-cn-check.js, tag=谷歌送中检测, img-url=g.circle.fill.system, enabled=true
 */

const TIMEOUT_MS = 8000;
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const HEADERS = {
  "User-Agent": UA,
  "Accept-Language": "en-US,en;q=0.9",
};

const rawParams =
  typeof $environment !== "undefined" ? $environment.params : "";
const policy =
  typeof rawParams === "string"
    ? rawParams
    : (rawParams && rawParams.policy) || "";

function buildOpts(redirection) {
  const opts = { redirection: redirection };
  if (policy) opts.policy = policy;
  return opts;
}

function getHeader(headers, name) {
  if (!headers) return "";
  const target = name.toLowerCase();
  for (const key in headers) {
    if (key.toLowerCase() === target) {
      return String(headers[key] || "");
    }
  }
  return "";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function errText(err) {
  if (!err) return "未知错误";
  if (typeof err === "string") return err;
  return err.error || err.message || String(err);
}

function isCaptchaPage(status, body, loc) {
  if (loc && /\/sorry\//i.test(loc)) return true;
  if (
    body &&
    /unusual traffic|g-recaptcha|www\.google\.com\/sorry/i.test(body)
  ) {
    return true;
  }
  return false;
}

function fetchWithTimeout(options, timeoutMs) {
  const start = Date.now();
  let timer = null;
  const timeoutPromise = new Promise(function (_, reject) {
    timer = setTimeout(function () {
      reject({ error: "请求超时 (>" + timeoutMs + "ms)" });
    }, timeoutMs);
  });
  const fetchPromise = $task.fetch(options).then(
    function (resp) {
      if (timer) clearTimeout(timer);
      return { resp: resp, ms: Date.now() - start };
    },
    function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    }
  );
  return Promise.race([fetchPromise, timeoutPromise]);
}

function normalizeUrl(base, loc) {
  if (!loc) return "";
  if (/^https?:\/\//i.test(loc)) return loc;
  if (loc.indexOf("/") === 0) return base + loc;
  return loc;
}

function extractHost(url) {
  const m = String(url || "").match(/^https?:\/\/([^\/?#]+)/i);
  return m ? m[1] : url;
}

// 探测 1：YouTube Premium 地区与可用性
async function checkYouTube() {
  const url = "https://www.youtube.com/premium";
  let res;
  try {
    res = await fetchWithTimeout(
      { url: url, method: "GET", headers: HEADERS, opts: buildOpts(false) },
      TIMEOUT_MS
    );
  } catch (err) {
    return {
      name: "YouTube",
      tag: "error",
      text: "请求失败：" + errText(err),
    };
  }

  let resp = res.resp;
  let ms = res.ms;
  let status = resp.statusCode;
  let body = resp.body || "";
  let loc = getHeader(resp.headers, "location");

  if (status >= 300 && status < 400 && loc) {
    if (isCaptchaPage(status, "", loc)) {
      return {
        name: "YouTube",
        tag: "captcha",
        status: status,
        ms: ms,
        text: "触发人机验证 (" + status + ")",
      };
    }
    if (/consent\.youtube\.com/i.test(loc)) {
      return {
        name: "YouTube",
        tag: "ok",
        region: "EU",
        status: status,
        ms: ms,
        text: "欧盟同意页 (EU) · " + ms + "ms",
      };
    }
    const nextUrl = normalizeUrl("https://www.youtube.com", loc);
    if (/^https?:\/\/(www\.)?youtube\.com\//i.test(nextUrl)) {
      try {
        const res2 = await fetchWithTimeout(
          {
            url: nextUrl,
            method: "GET",
            headers: HEADERS,
            opts: buildOpts(true),
          },
          TIMEOUT_MS
        );
        resp = res2.resp;
        ms += res2.ms;
        status = resp.statusCode;
        body = resp.body || "";
        loc = getHeader(resp.headers, "location");
      } catch (err) {
        return {
          name: "YouTube",
          tag: "error",
          status: status,
          ms: ms,
          text: "跳转后失败：" + errText(err),
        };
      }
    } else {
      return {
        name: "YouTube",
        tag: "unknown",
        status: status,
        ms: ms,
        text: "跳转至 " + extractHost(nextUrl) + " (" + status + ")",
      };
    }
  }

  if (isCaptchaPage(status, body, loc)) {
    return {
      name: "YouTube",
      tag: "captcha",
      status: status,
      ms: ms,
      text: "触发人机验证 (HTTP " + status + ")",
    };
  }
  if (status === 429 || status === 403) {
    return {
      name: "YouTube",
      tag: "rate_limit",
      status: status,
      ms: ms,
      text: "风控/限流 (HTTP " + status + ")",
    };
  }

  const glMatch =
    body.match(/"INNERTUBE_CONTEXT_GL"\s*:\s*"([A-Z]{2})"/) ||
    body.match(/"COUNTRY_CODE"\s*:\s*"([A-Z]{2})"/i) ||
    body.match(/"countryCode"\s*:\s*"([A-Z]{2})"/);
  const region = glMatch ? glMatch[1].toUpperCase() : "";
  const unavailable =
    /Premium is not available in your country|Premium is currently unavailable|您所在的国家/i.test(
      body
    );

  if (region === "CN") {
    return {
      name: "YouTube",
      tag: "cn",
      region: "CN",
      status: status,
      ms: ms,
      text: "CN（送中） · " + ms + "ms",
    };
  }
  if (region === "HK") {
    return {
      name: "YouTube",
      tag: "hk",
      region: "HK",
      status: status,
      ms: ms,
      text: "HK（香港" + (unavailable ? "，不支持 Premium" : "") + "） · " + ms + "ms",
    };
  }
  if (region) {
    return {
      name: "YouTube",
      tag: "ok",
      region: region,
      status: status,
      ms: ms,
      text:
        region +
        (unavailable ? "（不支持 Premium）" : "（支持 Premium）") +
        " · " +
        ms +
        "ms",
    };
  }
  if (unavailable) {
    return {
      name: "YouTube",
      tag: "unavail",
      status: status,
      ms: ms,
      text: "地区不支持 Premium（未取到国家码） · " + ms + "ms",
    };
  }
  return {
    name: "YouTube",
    tag: "unknown",
    status: status,
    ms: ms,
    text: "未识别地区 (HTTP " + status + ") · " + ms + "ms",
  };
}

// 探测 2：Google 服务条款页国家版本（通常比搜索页更少触发验证码）
async function checkGoogleTerms() {
  const url = "https://policies.google.com/terms?hl=en";
  let res;
  try {
    res = await fetchWithTimeout(
      { url: url, method: "GET", headers: HEADERS, opts: buildOpts(false) },
      TIMEOUT_MS
    );
  } catch (err) {
    return {
      name: "Google 条款",
      tag: "error",
      text: "请求失败：" + errText(err),
    };
  }

  let resp = res.resp;
  let ms = res.ms;
  let status = resp.statusCode;
  let body = resp.body || "";
  let loc = getHeader(resp.headers, "location");

  if (status >= 300 && status < 400 && loc) {
    if (isCaptchaPage(status, "", loc)) {
      return {
        name: "Google 条款",
        tag: "captcha",
        status: status,
        ms: ms,
        text: "触发人机验证 (" + status + ")",
      };
    }
    const nextUrl = normalizeUrl("https://policies.google.com", loc);
    if (/^https?:\/\/(policies|www)\.google\.com\//i.test(nextUrl)) {
      try {
        const res2 = await fetchWithTimeout(
          {
            url: nextUrl,
            method: "GET",
            headers: HEADERS,
            opts: buildOpts(true),
          },
          TIMEOUT_MS
        );
        resp = res2.resp;
        ms += res2.ms;
        status = resp.statusCode;
        body = resp.body || "";
        loc = getHeader(resp.headers, "location");
      } catch (err) {
        return {
          name: "Google 条款",
          tag: "error",
          status: status,
          ms: ms,
          text: "跳转后失败：" + errText(err),
        };
      }
    }
  }

  if (isCaptchaPage(status, body, loc)) {
    return {
      name: "Google 条款",
      tag: "captcha",
      status: status,
      ms: ms,
      text: "触发人机验证 (HTTP " + status + ")",
    };
  }
  if (status === 429 || status === 403) {
    return {
      name: "Google 条款",
      tag: "rate_limit",
      status: status,
      ms: ms,
      text: "风控/限流 (HTTP " + status + ")",
    };
  }

  const plain = body
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/[ \t]+/g, " ");
  const m = plain.match(/Country version\s*:\s*([^\n]{2,40})/i);

  if (m && m[1]) {
    const country = m[1].trim();
    const isCN =
      /\bChina\b/i.test(country) && !/Hong Kong|Taiwan|Macau/i.test(country);
    const isHK = /Hong Kong/i.test(country);
    return {
      name: "Google 条款",
      tag: isCN ? "cn" : isHK ? "hk" : "ok",
      country: country,
      status: status,
      ms: ms,
      text: country + " · " + ms + "ms",
    };
  }
  return {
    name: "Google 条款",
    tag: "unknown",
    status: status,
    ms: ms,
    text: "未提取到国家版本 (HTTP " + status + ") · " + ms + "ms",
  };
}

// 探测 3：google.com 是否触发域名跳转（不跟随重定向）
async function checkGoogleRedirect() {
  const url = "https://www.google.com/";
  let res;
  try {
    res = await fetchWithTimeout(
      { url: url, method: "GET", headers: HEADERS, opts: buildOpts(false) },
      TIMEOUT_MS
    );
  } catch (err) {
    return {
      name: "Google 首页",
      tag: "error",
      text: "请求失败：" + errText(err),
    };
  }

  const status = res.resp.statusCode;
  const ms = res.ms;
  const body = res.resp.body || "";
  const loc = getHeader(res.resp.headers, "location");

  if (isCaptchaPage(status, body, loc)) {
    return {
      name: "Google 首页",
      tag: "captcha",
      status: status,
      ms: ms,
      text: "触发人机验证 (HTTP " + status + ")",
    };
  }
  if (status === 429 || status === 403) {
    return {
      name: "Google 首页",
      tag: "rate_limit",
      status: status,
      ms: ms,
      text: "风控/限流 (HTTP " + status + ")",
    };
  }
  if (status >= 300 && status < 400 && loc) {
    const host = extractHost(loc);
    if (/google\.cn$/i.test(host)) {
      return {
        name: "Google 首页",
        tag: "cn",
        status: status,
        ms: ms,
        text: "跳转 " + host + "（高度疑似送中） · " + ms + "ms",
      };
    }
    if (/google\.com\.hk$/i.test(host)) {
      return {
        name: "Google 首页",
        tag: "hk_redirect",
        status: status,
        ms: ms,
        text: "跳转 " + host + "（CN/HK 常见） · " + ms + "ms",
      };
    }
    return {
      name: "Google 首页",
      tag: "ok",
      status: status,
      ms: ms,
      text: "跳转 " + host + " (" + status + ") · " + ms + "ms",
    };
  }
  if (status === 200) {
    return {
      name: "Google 首页",
      tag: "ok",
      status: status,
      ms: ms,
      text: "直连 200（无跳转） · " + ms + "ms",
    };
  }
  return {
    name: "Google 首页",
    tag: "unknown",
    status: status,
    ms: ms,
    text: "HTTP " + status + " · " + ms + "ms",
  };
}

function buildVerdict(yt, terms, g) {
  const tags = [yt.tag, terms.tag, g.tag];
  if (tags.indexOf("cn") !== -1) {
    return { color: "#d93025", label: "疑似已送中（CN）" };
  }
  if (yt.tag === "hk" || terms.tag === "hk") {
    return { color: "#e37400", label: "识别为香港（HK，非送中但部分服务受限）" };
  }
  if (yt.tag === "ok" || terms.tag === "ok") {
    const detail = terms.country || yt.region || "";
    const extra =
      g.tag === "hk_redirect" ? "（注意：首页跳转了 .hk）" : "";
    return {
      color: "#188038",
      label: "未送中" + (detail ? " · " + detail : "") + extra,
    };
  }
  if (tags.indexOf("unavail") !== -1) {
    return { color: "#e37400", label: "YouTube 提示地区受限，建议人工复核" };
  }
  if (tags.indexOf("captcha") !== -1 || tags.indexOf("rate_limit") !== -1) {
    return { color: "#e37400", label: "触发风控/验证码，暂无法判定送中" };
  }
  if (g.tag === "hk_redirect") {
    return { color: "#e37400", label: "仅检测到首页跳 .hk，建议复核" };
  }
  return { color: "#d93025", label: "未能明确判定（请看下方明细或日志）" };
}

(async function main() {
  try {
    const results = await Promise.all([
      checkYouTube(),
      checkGoogleTerms(),
      checkGoogleRedirect(),
    ]);
    const yt = results[0];
    const terms = results[1];
    const g = results[2];
    const verdict = buildVerdict(yt, terms, g);

    console.log(
      "[google-cn-check] policy=" +
        (policy || "(当前默认出口)") +
        "\n" +
        JSON.stringify({ verdict: verdict.label, yt: yt, terms: terms, google: g })
    );

    const html =
      '<div style="font-family:-apple-system;font-size:13px;line-height:1.6;text-align:left;padding:4px 8px;">' +
      '<div style="text-align:center;font-weight:bold;font-size:14px;margin-bottom:6px;">' +
      "〖 " + escapeHtml(policy || "当前活跃节点") + " 〗" +
      "</div>" +
      '<div style="text-align:center;font-weight:bold;color:' + verdict.color + ';margin-bottom:8px;">' +
      escapeHtml(verdict.label) +
      "</div>" +
      '<hr style="border:none;border-top:1px dashed #999;margin:6px 0;"/>' +
      "<div><b>YouTube：</b>" + escapeHtml(yt.text) + "</div>" +
      "<div><b>Google 条款：</b>" + escapeHtml(terms.text) + "</div>" +
      "<div><b>Google 首页：</b>" + escapeHtml(g.text) + "</div>" +
      "</div>";

    $done({ title: "Google 送中检测", htmlMessage: html });
  } catch (err) {
    console.log("[google-cn-check] fatal=" + errText(err));
    $done({
      title: "Google 送中检测",
      htmlMessage:
        '<div style="font-family:-apple-system;font-size:13px;text-align:center;color:#d93025;">脚本异常：' +
        escapeHtml(errText(err)) +
        "</div>",
    });
  }
})();
