function decodeEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .trim();
}

function getMetaContent(html, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const r1 = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["']`, 'i');
  const r2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i');
  const m = html.match(r1) || html.match(r2);
  return m ? decodeEntities(m[1]) : '';
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const targetUrl = (req.query.url || '').trim();

  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
    return res.status(400).json({ ok: false, error: 'সঠিক নিউজ লিংক দিন।' });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(targetUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'bn-BD,bn;q=0.9,en-US;q=0.8,en;q=0.7'
      }
    });
    clearTimeout(timer);

    if (!response.ok) {
      return res.status(200).json({
        ok: false,
        blocked: true,
        error: `ওয়েবসাইটটি অ্যাক্সেস ব্লক করেছে (Status: ${response.status})`
      });
    }

    const html = await response.text();
    if (/Just a moment|Attention Required! \| Cloudflare/i.test(html.slice(0, 2000))) {
      return res.status(200).json({ ok: false, blocked: true, error: 'Cloudflare বট প্রোটেকশন পাওয়া গেছে।' });
    }

    let title =
      getMetaContent(html, 'og:title') ||
      getMetaContent(html, 'twitter:title') ||
      (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, '') || '') ||
      (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
    title = decodeEntities(title).replace(/\s+/g, ' ');

    const description = getMetaContent(html, 'og:description') || getMetaContent(html, 'description');
    let image = getMetaContent(html, 'og:image') || getMetaContent(html, 'twitter:image');
    if (image) {
      try { image = new URL(image, targetUrl).href; } catch (e) {}
    }

    let publisher = getMetaContent(html, 'og:site_name');
    if (!publisher) {
      try { publisher = new URL(targetUrl).hostname.replace(/^www\./, ''); } catch (e) {}
    }

    // Extract clean article paragraphs
    const bodyOnly = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');

    const pMatches = [...bodyOnly.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)];
    const paragraphs = pMatches
      .map(m => decodeEntities(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')))
      .filter(t => t.length > 45);

    const articleText = paragraphs.slice(0, 20).join('\n\n').slice(0, 5000);

    return res.status(200).json({
      ok: Boolean(title || image || articleText),
      title,
      description,
      image,
      publisher,
      articleText
    });
  } catch (err) {
    return res.status(200).json({ ok: false, error: err.message || 'লিংক লোড করা যায়নি।' });
  }
};
