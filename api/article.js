module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }

  const apiKey = (process.env.GEMINI_API_KEY || body?.userApiKey || '').trim();
  if (!apiKey) {
    return res.status(400).json({
      ok: false,
      error: 'Vercel Environment Variables-এ GEMINI_API_KEY সেট করা নেই অথবা আপনার ব্যক্তিগত Key দিন।'
    });
  }

  const sourceText = (body?.sourceText || '').trim();
  const tone = body?.tone || 'news';
  if (!sourceText) {
    return res.status(400).json({ ok: false, error: 'নিউজের কোনো তথ্য পাওয়া যায়নি।' });
  }

  let styleInstruction = 'একটি নির্ভুল, প্রাঞ্জল ও SEO-বান্ধব পূর্ণাঙ্গ বাংলা নিউজ আর্টিকেল (আকর্ষণীয় শিরোনাম, সূচনা, বিস্তারিত ও উপসংহারসহ) লিখে দাও। হুবহু কপি না করে নিজের ভাষায় পুনর্লিখন করো এবং কোনো কাল্পনিক তথ্য বানাবে না।';
  if (tone === 'facebook') {
    styleInstruction = 'এই সংবাদের ওপর ভিত্তি করে একটি আকর্ষণীয় বাংলা ফেসবুক পোস্ট ক্যাপশন (প্রথম লাইনে শক্তিশালী হুক, সংক্ষিপ্ত মূল তথ্য, উপযুক্ত ইমোজি ও ৪-৫টি প্রাসঙ্গিক হ্যাশট্যাগসহ) লিখে দাও।';
  } else if (tone === 'summary') {
    styleInstruction = 'এই সংবাদের মূল পয়েন্টগুলো সহজ বাংলায় ৫টি বুলেট পয়েন্টে সংক্ষেপে লিখে দাও।';
  }

  const promptText = `তুমি একজন পেশাদার বাংলা সাংবাদিক ও কনটেন্ট রাইটার। নিচের সংবাদ তথ্যের ওপর ভিত্তি করে ${styleInstruction}\n\nসংবাদ তথ্য:\n${sourceText.slice(0, 6000)}`;

  let models = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-2.5-flash'];
  try {
    const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (listRes.ok) {
      const listData = await listRes.json();
      const available = (listData.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => m.name.replace('models/', ''))
        .filter(name => /gemini/i.test(name) && !/image|tts|audio|embedding|vision|robotics/i.test(name));
      const preferred = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-2.5-flash'].filter(p => available.includes(p));
      const flashOther = available.filter(n => /flash/i.test(n)).reverse();
      const otherModels = available.filter(n => !/flash/i.test(n)).reverse();
      const combined = [...new Set([...preferred, ...flashOther, ...otherModels])];
      if (combined.length > 0) models = combined;
    }
  } catch (e) {}

  let lastError = 'AI থেকে উত্তর পাওয়া যায়নি।';
  for (const model of models) {
    try {
      const aiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }] }],
            safetySettings: [
              { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
              { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
              { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
              { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' }
            ]
          })
        }
      );
      const data = await aiRes.json();
      if (aiRes.ok && data.candidates?.[0]?.content?.parts?.[0]?.text) {
        return res.status(200).json({ ok: true, article: data.candidates[0].content.parts[0].text });
      }
      lastError = data.error?.message || `Status ${aiRes.status}`;
      if (/API key/i.test(lastError) || aiRes.status === 401 || aiRes.status === 403) break;
    } catch (e) {
      lastError = e.message;
    }
  }

  return res.status(500).json({ ok: false, error: lastError });
};
