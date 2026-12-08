// Read-only provider authentication check. Never returns the key or raw upstream errors.
export async function checkDeepSeekKey(key,fetcher=fetch){
 if(!key)return {state:'missing',message:'API key belum tersimpan. Masukkan key lalu simpan.'};
 try{
 const r=await fetcher('https://api.deepseek.com/models',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(10000)});
 if(r.status===401||r.status===403)return {state:'invalid',message:'API key tersimpan, tetapi ditolak oleh DeepSeek. Periksa key atau izin akun.'};
 if(!r.ok)return {state:'unavailable',message:'API key tersimpan. DeepSeek belum dapat diperiksa; coba Cek koneksi lagi nanti.'};
 const data=await r.json();if(!Array.isArray(data.data))return {state:'unavailable',message:'Key tersimpan, tetapi respons pemeriksaan belum dapat dibaca.'};
 return {state:'connected',message:'Koneksi berhasil: API key diterima DeepSeek. Pemeriksaan ini tidak mengirim percakapan atau meminta jawaban AI.'};
 }catch{return {state:'unavailable',message:'API key tersimpan, tetapi koneksi ke DeepSeek belum dapat diperiksa. Coba lagi nanti.'};}
}
