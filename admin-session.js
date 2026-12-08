/* Device persistence only. The server still validates and can revoke every session. */
(() => {
'use strict';
const deviceKey='ipi_shop_admin_remembered_v1',tokenKey='ipi_shop_admin_token',expiryKey='ipi_shop_admin_expires_at',challengeKey='ipi_shop_admin_challenge';
const valid=token=>typeof token==='string'&&/^[a-f0-9]{64}$/.test(token);
function create({persistent=()=>window.localStorage,temporary=()=>window.sessionStorage,now=()=>Date.now()}={}){
 const get=(storage,key)=>{try{return storage().getItem(key);}catch{return null;}};
 const put=(storage,key,value)=>{try{storage().setItem(key,value);return storage().getItem(key)===value;}catch{return false;}};
 const remove=(storage,key)=>{try{storage().removeItem(key);}catch{}};
 function clear(){remove(persistent,deviceKey);remove(temporary,tokenKey);remove(temporary,expiryKey);remove(temporary,challengeKey);}
 function read(){
  const raw=get(persistent,deviceKey);
  if(raw){try{const saved=JSON.parse(raw);if(valid(saved.token)&&Number.isFinite(saved.expiresAt)&&saved.expiresAt>now())return saved.token;}catch{}remove(persistent,deviceKey);}
  const token=get(temporary,tokenKey),expires=get(temporary,expiryKey);
  if(valid(token)&&(!expires||(Number.isFinite(Number(expires))&&Number(expires)>now())))return token;
  remove(temporary,tokenKey);remove(temporary,expiryKey);return '';
 }
 function save(token,seconds,remember){
  if(!valid(token)||!Number.isFinite(seconds)||seconds<=0)throw Error('Sesi masuk tidak valid.');
  clear();const expiresAt=now()+Math.min(seconds,30*86400)*1000;
  const remembered=remember===true&&put(persistent,deviceKey,JSON.stringify({token,expiresAt}));
  put(temporary,tokenKey,token);put(temporary,expiryKey,String(expiresAt));return remembered;
 }
 return {read,save,clear,getChallenge:()=>get(temporary,challengeKey)||'',setChallenge:value=>put(temporary,challengeKey,value),clearChallenge:()=>remove(temporary,challengeKey)};
}
window.IPIAdminSession={create,deviceKey};
})();
