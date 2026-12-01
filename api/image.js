module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const imgUrl = (req.query.url || '').trim();

  if (!imgUrl || !/^https?:\/\//i.test(imgUrl)) {
    return res.status(400).send('Invalid image URL');
  }

  try {
    const origin = new URL(imgUrl).origin;
    const response = await fetch(imgUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        'Referer': origin + '/',
        'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
      }
    });

    if (!response.ok) {
      return res.status(response.status).send('Image fetch failed');
    }

    const contentType = response.headers.get('content-type') || 'image/jpeg';
    const buffer = Buffer.from(await response.arrayBuffer());

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(buffer);
  } catch (err) {
    return res.status(500).send('Proxy error');
  }
};
