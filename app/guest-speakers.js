import {jsonApi,apiFetch} from './session.js';
import {markDialogFormClean} from './dialog-scroll-lock.js';
import {notice} from './toast.js';
const $=id=>document.getElementById(id);
const form=$('guest-form'), dialog=$('guest-editor'), grid=$('guest-grid');
const endpoint='/api/guest-speakers';
let people=[], editing=null, photo, photoBusy=false, saving=false, generation=0, photoGeneration=0, previewUrl;
const photos=new Map();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const initials=name=>name.trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('')||'?';
const fmt=date=>date?new Intl.DateTimeFormat('it-IT',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')):'Mai registrata';
const last=p=>p.visits[0]?.date||'';
function avatar(el,name,url){
 el.replaceChildren();
 if(url){const img=document.createElement('img');img.src=url;img.alt='Foto di '+name;el.append(img);}
 else el.textContent=initials(name);
}
async function loadPhoto(person){
 if(!person.hasPhoto)return null;
 if(!photos.has(person.id)){
   const pending=apiFetch(endpoint+'?photo='+encodeURIComponent(person.id)).then(async response=>{
     if(!response.ok)return null;
     const blob=await response.blob();
     if(photos.get(person.id)!==pending)return null;
     return URL.createObjectURL(blob);
   }).catch(()=>null);
   photos.set(person.id,pending);
 }
 return photos.get(person.id);
}
function clearPhotos(){
 for(const promise of photos.values())promise.then(url=>{if(url)URL.revokeObjectURL(url);});
 photos.clear();
}
function render(){
 const q=$('guest-search').value.trim().toLocaleLowerCase('it');
 const sort=$('guest-sort').value;
 const list=people.filter(p=>[p.name,p.city,p.email,p.phone,p.notes,...p.visits.map(v=>v.title)].join(' ').toLocaleLowerCase('it').includes(q));
 list.sort((a,b)=>{if(sort!=='name'){const x=last(a),y=last(b);if(x!==y){if(!x)return sort==='old'?-1:1;if(!y)return sort==='old'?1:-1;return sort==='old'?x.localeCompare(y):y.localeCompare(x);}}return a.name.localeCompare(b.name,'it');});
 $('guest-count').textContent=list.length+' '+(list.length===1?'relatore':'relatori')+(list.length!==people.length?' di '+people.length:'');
 grid.replaceChildren();
 if(!list.length){const empty=document.createElement('div');empty.className='guest-empty panel';empty.innerHTML=people.length?'<h2>Nessun risultato</h2><p>Prova un’altra ricerca.</p>':'<h2>La rubrica è ancora vuota</h2><p>Aggiungi il primo relatore ospite per conservare i contatti e lo storico delle visite.</p><button class="primary" type="button" data-new-guest>＋ Aggiungi relatore</button>';grid.append(empty);return;}
 for(const p of list){
   const card=document.createElement('article');card.className='guest-card panel';
   const email=p.email?'<a href="mailto:'+esc(encodeURIComponent(p.email))+'">'+esc(p.email)+'</a>':'';
   const phone=p.phone?'<a href="tel:'+esc(p.phone.replace(/[^+\d]/g,''))+'">'+esc(p.phone)+'</a>':'';
   card.innerHTML='<header class="guest-card-header"><div class="guest-avatar">'+esc(initials(p.name))+'</div><div><h2>'+esc(p.name)+'</h2><p>'+esc(p.city||'Città non indicata')+'</p></div></header>'+
   '<div class="guest-last"><div><small>Ultima visita</small><strong>'+esc(fmt(last(p)))+'</strong>'+(p.visits[0]?.title?'<span>'+esc(p.visits[0].title)+'</span>':'')+'</div><span class="guest-visit-badge">'+p.visits.length+' '+(p.visits.length===1?'visita':'visite')+'</span></div>'+
   '<div class="guest-contacts"><small>CONTATTI</small>'+(email||phone?email+phone:'<span class="muted">Nessun recapito</span>')+'</div>'+
   (p.notes?'<p class="guest-notes">'+esc(p.notes)+'</p>':'')+
   (p.visits.length?'<details class="guest-history"><summary>Storico delle visite</summary><ul>'+p.visits.map(v=>'<li><strong>'+esc(fmt(v.date))+'</strong>'+ (v.title?'<span>'+esc(v.title)+'</span>':'')+'</li>').join('')+'</ul></details>':'')+
   '<footer><button type="button" class="plain" data-guest-id="'+esc(p.id)+'">Modifica scheda →</button></footer>';
   grid.append(card);
   if(p.hasPhoto)loadPhoto(p).then(url=>{if(url&&card.isConnected)avatar(card.querySelector('.guest-avatar'),p.name,url);});
 }
}
export async function loadGuests(){
 const seq=++generation;
 $('guest-status').textContent='Caricamento dei relatori…';
 $('guest-add').disabled=true;
 grid.replaceChildren();
 try{const data=await jsonApi(endpoint);if(seq!==generation)return; people=data;clearPhotos();render();$('guest-status').textContent='';$('guest-add').disabled=false;}
 catch(e){if(seq===generation)$('guest-status').textContent=e.message+' — Riprova riaprendo il modulo.';}
}
function visitRow(v={date:'',title:''}){
 const row=document.createElement('div');row.className='guest-visit-row';
 row.innerHTML='<label>Data<input type="date" name="visit-date" required value="'+esc(v.date)+'"></label><label>Occasione<input name="visit-title" maxlength="200" value="'+esc(v.title)+'" placeholder="Es. Convegno uomini"></label><button type="button" class="plain" aria-label="Rimuovi visita">×</button>';
 row.querySelector('button').onclick=()=>row.remove();$('guest-visits').append(row);
}
function visits(){return [...$('guest-visits').children].map(row=>({date:row.querySelector('[name="visit-date"]').value,title:row.querySelector('[name="visit-title"]').value}));}
function state(){return JSON.stringify([form.elements.name.value,form.elements.city.value,form.elements.email.value,form.elements.phone.value,form.elements.notes.value,visits(),photo,photoBusy]);}
function resetPreview(){if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=undefined;}}
function setPreview(url){avatar($('guest-photo-preview'),form.elements.name.value,url);}
function edit(person=null){
 editing=person;photo=undefined;photoBusy=false;saving=false;++photoGeneration;resetPreview();form.reset();
 $('guest-editor-title').textContent=person?'Modifica relatore':'Nuovo relatore';
 $('guest-form-status').textContent='';$('guest-delete').hidden=!person;
 for(const f of ['name','city','email','phone','notes'])form.elements[f].value=person?.[f]??'';
 $('guest-visits').replaceChildren();(person?.visits??[]).forEach(visitRow);setPreview(null);
 $('guest-save').disabled=false;$('guest-delete').disabled=false;
 markDialogFormClean(form,state);dialog.showModal();
 const seq=photoGeneration;
 if(person?.hasPhoto)loadPhoto(person).then(url=>{if(dialog.open&&seq===photoGeneration&&photo===undefined)setPreview(url);});
}
async function resize(file){
 if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw new Error('Scegli un’immagine fino a 20 MB.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas'), scale=Math.min(1,420/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  let data=canvas.toDataURL('image/jpeg',.82).split(',')[1];
  if(data.length>180000)data=canvas.toDataURL('image/jpeg',.55).split(',')[1];
  if(data.length>180000)throw new Error('Foto troppo grande.');
  return data;
 }finally{URL.revokeObjectURL(url);}
}
$('guest-photo').addEventListener('change',async()=>{
 const file=$('guest-photo').files[0];if(!file)return;
 const seq=++photoGeneration;photoBusy=true;$('guest-save').disabled=true;
 try{const data=await resize(file);if(seq!==photoGeneration)return;photo=data;resetPreview();previewUrl=URL.createObjectURL(new Blob([Uint8Array.from(atob(photo),c=>c.charCodeAt(0))],{type:'image/jpeg'}));setPreview(previewUrl);$('guest-form-status').textContent='';}
 catch(e){if(seq===photoGeneration)$('guest-form-status').textContent=e.message;}
 finally{if(seq===photoGeneration){photoBusy=false;$('guest-save').disabled=false;}}
});
$('guest-remove-photo').onclick=()=>{++photoGeneration;photoBusy=false;photo=null;$('guest-photo').value='';resetPreview();setPreview(null);$('guest-save').disabled=false;};
$('guest-add-visit').onclick=()=>{if($('guest-visits').children.length<100)visitRow();};
$('guest-search').oninput=render;$('guest-sort').onchange=render;$('guest-add').onclick=()=>edit();
grid.onclick=e=>{if(e.target.closest('[data-new-guest]'))edit();const button=e.target.closest('[data-guest-id]');if(button){const p=people.find(p=>p.id===button.dataset.guestId);if(p)edit(p);}};
$('guest-close').onclick=()=>{if(!saving)dialog.requestClose?dialog.requestClose():dialog.dispatchEvent(new Event('cancel',{cancelable:true}))&&dialog.close();};
$('guest-cancel').onclick=()=>{if(!saving)dialog.close();};
dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
dialog.addEventListener('close',()=>{++photoGeneration;resetPreview();});
async function mutate(payload,message){
 if(saving||photoBusy)return;
 saving=true;$('guest-save').disabled=$('guest-delete').disabled=true;$('guest-form-status').textContent='';
 try{await jsonApi(endpoint,payload);dialog.close();notice(message);await loadGuests();}
 catch(e){$('guest-form-status').textContent=e.message;}
 finally{saving=false;$('guest-save').disabled=$('guest-delete').disabled=false;}
}
form.onsubmit=e=>{
 e.preventDefault();
 const values=Object.fromEntries(new FormData(form));
 mutate({action:'save',id:editing?.id,version:editing?.version,name:values.name,city:values.city,email:values.email,phone:values.phone,notes:values.notes,visits:visits(),photo},'Relatore salvato.');
};
$('guest-delete').onclick=()=>{if(editing&&confirm('Eliminare '+editing.name+' e il relativo storico delle visite?'))mutate({action:'delete',id:editing.id,version:editing.version},'Relatore eliminato.');};
