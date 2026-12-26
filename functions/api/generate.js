const BENTUK = {
  flashcard: 'Buat 10 flashcard. {"items":[{"depan":"pertanyaan","belakang":"jawaban"}]}',
  rangkuman: 'Buat rangkuman: gabungkan ide pokok per subtopik dengan bahasa sendiri. {"items":[{"judul":"","poin":[""]}]}',
  ringkasan: 'Buat ringkasan sangat singkat (maksimal 3 paragraf pendek), ikuti urutan materi. {"items":["paragraf"]}',
  slide: 'Buat 5-8 slide, tiap slide 3-5 poin pendek. {"items":[{"judul":"","poin":[""]}]}',
  kuis: 'Buat 8 soal pilihan ganda, 4 opsi. "jawaban" = nomor opsi benar mulai 0. {"items":[{"soal":"","opsi":["","","",""],"jawaban":0,"alasan":""}]}'
};
const balas = (data, status = 200) => Response.json(data, { status });

async function kunciHari(request) {
  const hari = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // WIB
  const asal = hari + (request.headers.get('cf-connecting-ip') || '');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(asal));
  return [...new Uint8Array(hash)].map(x => x.toString(16).padStart(2, '0')).join('');
}

export async function onRequestGet({ request, env }) {
  if (!env.BATAS) return balas({ batas: null });
  const pakai = Number(await env.BATAS.get(await kunciHari(request))) || 0;
  return balas({ pakai, batas: Number(env.LIMIT) || 10 });
}

export async function onRequestPost({ request, env }) {
  if (!env.AI) return balas({ error: 'Binding AI belum dipasang di Cloudflare.' }, 500);
  try {
    const { teks, jenis } = await request.json();
    if (!BENTUK[jenis] || typeof teks !== 'string' || teks.trim().length < 50) return balas({ error: 'Materi minimal 50 karakter.' }, 400);
    if (teks.length > 6000) return balas({ error: 'Materi maksimal 6000 karakter. Bagi per bab.' }, 400);
    // Batas per pengunjung per hari (butuh binding KV "BATAS")
    if (env.BATAS) {
      const kunci = await kunciHari(request);
      const pakai = Number(await env.BATAS.get(kunci)) || 0;
      if (pakai >= (Number(env.LIMIT) || 10)) return balas({ error: 'Batas harian tercapai. Coba lagi besok.' }, 429);
      await env.BATAS.put(kunci, String(pakai + 1), { expirationTtl: 172800 });
    }
    const hasil = await env.AI.run(env.MODEL || '@cf/meta/llama-3.1-8b-instruct-fast', {
      messages: [
        { role: 'system', content: 'Kamu asisten belajar. Jawab dalam bahasa Indonesia, hanya dari materi yang diberikan. Balas HANYA JSON valid tanpa teks lain. ' + BENTUK[jenis] },
        { role: 'user', content: teks }
      ],
      max_tokens: 2500,
      temperature: 0.3
    });
    const r = hasil.response;
    const data = typeof r === 'object' ? r : JSON.parse(r.slice(r.indexOf('{'), r.lastIndexOf('}') + 1));
    if (!Array.isArray(data.items) || !data.items.length) throw new Error('kosong');
    return balas(data);
  } catch (e) {
    console.error(e);
    return balas({ error: 'AI gagal membuat hasil. Coba lagi atau pendekkan materi.' }, 502);
  }
}
