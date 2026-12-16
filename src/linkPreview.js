// Lee título, imagen y precio de una página de producto usando un proxy gratuito

const PROXIES = [
  async (url, signal) => {
    const r = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`, { signal });
    if (!r.ok) throw new Error("proxy");
    const j = await r.json();
    if (!j.contents) throw new Error("vacío");
    return j.contents;
  },
  async (url, signal) => {
    const r = await fetch(`https://corsproxy.io/?url=${encodeURIComponent(url)}`, { signal });
    if (!r.ok) throw new Error("proxy");
    return r.text();
  },
];

// "1.299,99" / "1,299.99" / "59,9" / "€ 59.90" -> número
function toNumber(raw) {
  let s = String(raw).replace(/[^\d.,]/g, "");
  if (!s) return null;
  const c = s.lastIndexOf(",");
  const d = s.lastIndexOf(".");
  if (c > -1 && d > -1) {
    s = c > d ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (c > -1) {
    s = /,\d{1,2}$/.test(s) ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if (d > -1 && /^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  const n = parseFloat(s);
  return n > 0 ? n : null;
}

function findPrice(node) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const x of node) {
      const r = findPrice(x);
      if (r != null) return r;
    }
    return null;
  }
  if (node.offers) {
    const o = Array.isArray(node.offers) ? node.offers[0] : node.offers;
    const p = o?.price ?? o?.lowPrice ?? o?.priceSpecification?.price;
    if (p != null && toNumber(p)) return toNumber(p);
  }
  for (const v of Object.values(node)) {
    const r = findPrice(v);
    if (r != null) return r;
  }
  return null;
}

function parse(html, baseUrl) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = (...names) => {
    for (const n of names) {
      const el = doc.querySelector(`meta[property="${n}"],meta[name="${n}"],meta[itemprop="${n}"]`);
      const v = el?.getAttribute("content");
      if (v && v.trim()) return v.trim();
    }
    return "";
  };

  let title = meta("og:title", "twitter:title") || doc.querySelector("title")?.textContent?.trim() || "";
  title = title.replace(/\s+/g, " ").slice(0, 140);

  let image = meta("og:image", "og:image:url", "twitter:image");
  if (image) {
    try {
      image = new URL(image, baseUrl).href;
    } catch {
      image = "";
    }
  }

  let price = toNumber(meta("product:price:amount", "og:price:amount", "price"));
  if (!price) {
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const p = findPrice(JSON.parse(s.textContent));
        if (p) {
          price = p;
          break;
        }
      } catch {
        // JSON-LD mal formado: se ignora
      }
    }
  }
  if (!price) {
    const el = doc.querySelector('[itemprop="price"]');
    price = toNumber(el?.getAttribute("content") || el?.textContent || "");
  }

  return { title, image, price };
}

export async function fetchPreview(url) {
  const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  for (const proxy of PROXIES) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const html = await proxy(full, ctrl.signal);
      const res = parse(html, full);
      if (res.title || res.image || res.price) return res;
    } catch {
      // se prueba con el siguiente proxy
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}