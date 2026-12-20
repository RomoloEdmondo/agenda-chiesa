import {apiFetch,jsonApi,mayEdit} from './session.js';
import {markDialogFormClean} from './dialog-scroll-lock.js';
const $=id=>document.getElementById(id);
const endpoint='/api/external-speakers';
const form=$('es-form'), dialog=$('es-editor');
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,action,cls='plain')=>{const b=el('button',text,cls);b.type='button';b.onclick=action;return b;};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format();
const fmt=date=>new Intl.DateTimeFormat('it-IT',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const initials=name=>name.trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('')||'?';
const normal=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('it');
const lastVisit=s=>s.visits.filter(v=>v.date<=today())[0]?.date||'';
let speakers=[],editing=null,photoChange,photoPending=false,saving=false,loading=false,previewUrl;
const photos=new Map();
function clearPhotos(){for(const value of photos.values())value.then(url=>{if(url)URL.revokeObjectURL(url);});photos.clear();}
function photoUrl(person){
  if(!person.hasPhoto)return Promise.resolve(null);
  if(!photos.has(person.id))photos.set(person.id,apiFetch(endpoint+'?photo='+encodeURIComponent(person.id)).then(async r=>r.ok?URL.createObjectURL(await r.blob()):null).catch(()=>null));
  return photos.get(person.id);
}
function displayPhoto(target,name,url){
  target.textContent=initials(name);
  if(url){const img=el('img');img.alt='';img.src=url;target.replaceChildren(img);}
}
function avatar(person){
  const node=el('div',initials(person.name),'es-avatar');
  photoUrl(person).then(url=>{if(node.isConnected&&url)displayPhoto(node,person.name,url);});
  return node;
}
function contact(label,value,href){
  const a=el('a',value,'es-contact');a.href=href;a.setAttribute('aria-label',label+': '+value);return a;
}
function card(person){
  const item=el('article','','es-card panel');
  const head=el('div','','es-card-head'),identity=el('div','','es-identity');
  identity.append(el('h3',person.name),el('p',person.city||'Città non indicata','muted'));
  head.append(avatar(person),identity);
  if(mayEdit())head.append(button('Modifica',()=>openEditor(person),'plain es-edit'));
  item.append(head);
  const recent=lastVisit(person);
  const visit=el('div','','es-last');
  visit.append(el('small','ULTIMA VISITA'),el('strong',recent?fmt(recent):'Non registrata'));
  if(recent){const latest=person.visits.find(v=>v.date===recent);if(latest?.event)visit.append(el('span',latest.event));}
  item.append(visit);
  if(person.email||person.phone){
    const row=el('div','','es-contacts');
    if(person.email)row.append(contact('Email',person.email,'mailto:'+person.email));
    if(person.phone)row.append(contact('Telefono',person.phone,'tel:'+person.phone.replace(/[^+\d]/g,'')));
    item.append(row);
  }
  if(person.notes)item.append(el('p',person.notes,'es-notes muted'));
  const details=el('details','','es-history'),summary=el('summary','Storico visite · '+person.visits.length);
  details.append(summary);
  if(person.visits.length){
    const list=el('ul');
    for(const v of person.visits){const li=el('li');li.append(el('strong',fmt(v.date)),el('span',v.event||'Visita'));list.append(li);}
    details.append(list);
  }else details.append(el('p','Nessuna visita registrata.','muted'));
  item.append(details);return item;
}
function render(){
  const q=normal($('es-search').value.trim()),sort=$('es-sort').value,visitFilter=$('es-visit-filter').value;
  const matching=speakers.filter(s=>(visitFilter==='all'||(visitFilter==='visited'?s.visits.length>0:s.visits.length===0))&&normal([s.name,s.city,s.email,s.phone,s.notes,...s.visits.map(v=>v.event)].join(' ')).includes(q));
  const byName=(a,b)=>a.name.localeCompare(b.name,'it',{sensitivity:'base'});
  matching.sort((a,b)=>sort==='recent'?lastVisit(b).localeCompare(lastVisit(a))||byName(a,b):sort==='old'?lastVisit(a).localeCompare(lastVisit(b))||byName(a,b):byName(a,b));
  $('es-status').textContent=matching.length+' di '+speakers.length+' '+(speakers.length===1?'relatore':'relatori');
  $('es-grid').replaceChildren(...matching.map(card));
  if(!matching.length){
    const box=el('div','','es-empty panel');
    const filtered=Boolean(q)||visitFilter!=='all';
    box.append(el('h3',filtered?'Nessun risultato':'La rubrica è ancora vuota'),el('p',filtered?'Prova a cambiare ricerca o filtro.':'Aggiungi i relatori che desiderate invitare.','muted'));
    if(!filtered&&mayEdit())box.append(button('＋ Aggiungi il primo relatore',()=>openEditor(null),'primary'));
    $('es-grid').append(box);
  }
}
export async function loadExternalSpeakers(){
  $('es-add').hidden=!mayEdit();
  if(loading)return;
  loading=true;$('es-status').textContent='Caricamento…';
  try{const data=await jsonApi(endpoint);clearPhotos();speakers=data.speakers;render();}
  catch(e){$('es-grid').replaceChildren();$('es-status').textContent=e.message;$('es-grid').append(button('Riprova',loadExternalSpeakers));}
  finally{loading=false;}
}
function visitRow(v={date:'',event:''}){
  const row=el('div','','es-visit-row'), date=el('input'),event=el('input');
  date.type='date';date.required=true;date.max=today();date.name='visitDate';date.value=v.date;date.setAttribute('aria-label','Data visita');
  event.name='visitEvent';event.maxLength=180;event.value=v.event;event.placeholder='Occasione / evento';event.setAttribute('aria-label','Occasione della visita');
  const remove=button('×',()=>row.remove(),'square es-danger');remove.title='Rimuovi visita';remove.setAttribute('aria-label','Rimuovi visita');
  row.append(date,event,remove);$('es-visits').append(row);
}
function resetPreview(){if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=undefined;}
function openEditor(person){
  if(!mayEdit()||saving)return;
  editing=person;photoChange=undefined;photoPending=false;resetPreview();form.reset();
  for(const key of ['name','city','email','phone','notes'])form.elements[key].value=person?.[key]||'';
  $('es-editor-title').textContent=person?'Modifica relatore':'Nuovo relatore';
  $('es-delete').hidden=!person;$('es-remove-photo').hidden=!person?.hasPhoto;
  $('es-form-status').textContent='';$('es-visits').replaceChildren();
  for(const visit of person?.visits||[])visitRow(visit);
  displayPhoto($('es-preview'),person?.name||'',null);
  if(person)photoUrl(person).then(url=>{if(editing===person&&photoChange===undefined&&dialog.open)displayPhoto($('es-preview'),person.name,url);});
  markDialogFormClean(form,()=>JSON.stringify([new FormData(form).get('name'),...['city','email','phone','notes'].map(k=>form.elements[k].value),[...$('es-visits').children].map(r=>[r.children[0].value,r.children[1].value]),photoChange]));
  dialog.showModal();
}
async function encodePhoto(file){
  if(file.size>15*1024*1024)throw new Error('Scegli una foto di massimo 15 MB.');
  const url=URL.createObjectURL(file),img=new Image();
  try{
    img.src=url;await img.decode();
    const scale=Math.min(1,420/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    for(const quality of [.84,.7,.55,.4,.25]){
      const data=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if(data&&data.length<=120000)return data;
    }
    throw new Error('Foto troppo grande. Scegli un’altra immagine.');
  }finally{URL.revokeObjectURL(url);}
}
$('es-photo').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  photoPending=true;$('es-save').disabled=true;$('es-form-status').textContent='Preparazione foto…';
  try{
    photoChange=await encodePhoto(file);resetPreview();
    previewUrl=URL.createObjectURL(new Blob([Uint8Array.from(atob(photoChange),c=>c.charCodeAt(0))],{type:'image/jpeg'}));
    displayPhoto($('es-preview'),form.elements.name.value,previewUrl);$('es-remove-photo').hidden=false;$('es-form-status').textContent='';
  }catch(err){$('es-form-status').textContent=err.message||'Impossibile leggere la foto.';}
  finally{photoPending=false;$('es-save').disabled=false;e.target.value='';}
};
$('es-remove-photo').onclick=()=>{photoChange=null;resetPreview();displayPhoto($('es-preview'),form.elements.name.value,null);$('es-remove-photo').hidden=true;};
$('es-add-visit').onclick=()=>{if($('es-visits').children.length<100)visitRow();};
$('es-add').onclick=()=>openEditor(null);
$('es-search').oninput=render;$('es-sort').onchange=render;$('es-visit-filter').onchange=render;
function close(){if(saving||photoPending)return;dialog.close();resetPreview();}
$('es-cancel').onclick=close;$('es-close').onclick=()=>{if(!saving&&!photoPending)dialog.requestClose?dialog.requestClose():close();};
dialog.addEventListener('cancel',e=>{if(saving||photoPending)e.preventDefault();});
dialog.addEventListener('close',resetPreview);
async function submit(data){
  if(saving||photoPending)return;
  saving=true;$('es-save').disabled=true;$('es-delete').disabled=true;$('es-form-status').textContent='Salvataggio…';
  try{await jsonApi(endpoint,data);dialog.close();resetPreview();await loadExternalSpeakers();}
  catch(e){$('es-form-status').textContent=e.message;}
  finally{saving=false;$('es-save').disabled=false;$('es-delete').disabled=false;}
}
form.onsubmit=e=>{
  e.preventDefault();
  const data=Object.fromEntries(['name','city','email','phone','notes'].map(k=>[k,form.elements[k].value]));
  data.visits=[...$('es-visits').children].map(r=>({date:r.children[0].value,event:r.children[1].value}));
  if(editing)Object.assign(data,{id:editing.id,version:editing.version});
  if(photoChange!==undefined)data.photo=photoChange;
  submit(data);
};
$('es-delete').onclick=()=>{if(editing&&confirm('Eliminare '+editing.name+' e il relativo storico delle visite?'))submit({id:editing.id,version:editing.version,action:'delete'});};
