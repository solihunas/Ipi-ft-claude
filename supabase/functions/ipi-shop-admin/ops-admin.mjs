import{validEmail}from'./email-admin.mjs';
const validClass=c=>['real','test','unreviewed'].includes(c),uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/i.test(s);
export async function operationsAdmin(b,rpc,parent,hash,random){
 const result=(status,body)=>({status,body}),bad=message=>result(400,{ok:false,message});
 if(b.action==='ops_get'){if(b.class&&!validClass(b.class))return bad('Filter data tidak valid.');return result(200,{ok:true,operations:await rpc('ipi_ops_get',{p_class:b.class||''})});}
 if(b.action==='ops_test_start'){
 if(typeof b.recipient!=='string'||(b.recipient!==''&&!validEmail(b.recipient)))return bad('Isi email internal yang valid, atau kosongkan untuk uji chat tanpa pengiriman email.');
 const token=random();const session=await rpc('ipi_ops_test_start',{p_admin:parent,p_hash:await hash(token),p_recipient:b.recipient});return result(200,{ok:true,session:{...session,token}});
 }
 if(b.action==='ops_test_stop'){await rpc('ipi_ops_test_stop',{p_admin:parent});return result(200,{ok:true});}
 if(b.action==='ops_classify'){
 if(!['order','chat'].includes(b.entity)||!uuid(b.id)||!Number.isInteger(b.version)||b.version<1||!validClass(b.class)||(b.recipient!==undefined&&typeof b.recipient!=='string')||(b.recipient&&!validEmail(b.recipient)))return bad('Klasifikasi tidak valid.');
 const r=await rpc('ipi_ops_classify',{p_entity:b.entity,p_id:b.id,p_version:b.version,p_class:b.class,p_recipient:b.recipient||''});
 if(r.error)return result(r.error==='conflict'?409:400,{ok:false,message:r.error==='busy'?'Email sedang dikirim. Tunggu sebelum mengubah klasifikasi.':r.error==='conflict'?'Data berubah di sesi lain. Muat ulang sebelum menandai.':'Data tidak ditemukan.'});return result(200,{ok:true,...r});
 }
 return bad('Tindakan data tidak dikenal.');
}
