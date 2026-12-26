const BENTUK = {
  flashcard: 'Buat 10 flashcard. {"items":[{"depan":"pertanyaan","belakang":"jawaban"}]}',
  rangkuman: 'Buat rangkuman: gabungkan ide pokok per subtopik dengan bahasa sendiri. {"items":[{"judul":"","poin":[""]}]}',
  ringkasan: 'Buat ringkasan sangat singkat (maksimal 3 paragraf pendek), ikuti urutan materi. {"items":["paragraf"]}',
  slide: 'Buat 5-8 slide, tiap slide 3-5 poin pendek. {"items":[{"judul":"","poin":[""]}]}',
  kuis: 'Buat 8 soal pilihan ganda, 4 opsi. "jawaban" = nomor opsi benar mulai 0. {"items":[{"soal":"","opsi":["","","",""],"jawaban":0,"alasan":""}]}'
};
const balas = (data, status = 200) => Response.json(data, { status });

export async function onRequestPost({ request, env }) {
  if (env.APP_CODE && request.headers.get('x-kode') !== env.APP_CODE) return balas({ error: 'Kode akses salah.' }, 401);
  if (!env.AI) return balas({ error: 'Binding AI belum dipasang di Cloudflare.' }, 500);
  try {
    const { teks, jenis } = await request.json();
    if (!BENTUK[jenis] || typeof teks !== 'string' || teks.trim().length < 50) return balas({ error: 'Materi minimal 50 karakter.' }, 400);
    if (teks.length > 6000) return balas({ error: 'Materi maksimal 6000 karakter. Bagi per bab.' }, 400);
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
