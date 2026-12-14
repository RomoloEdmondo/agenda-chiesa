import {apiFetch} from './session.js';

const byId=id=>document.getElementById(id);
const types={
  'application/pdf':'PDF',
  'image/jpeg':'Immagine JPG',
  'image/png':'Immagine PNG',
  'image/gif':'Immagine GIF',
  'image/webp':'Immagine WebP',
  'text/plain':'Documento di testo'
};
const textLimit=512*1024;
let request,objectUrl,currentBlob,currentFile,initialized=false;
const formatSize=bytes=>bytes>=1024*1024
  ? (bytes/(1024*1024)).toLocaleString('it-IT',{maximumFractionDigits:2})+' MB'
  : Math.max(1,Math.round(bytes/1024))+' KB';

function reset() {
  request?.abort();
  request=undefined;
  byId('file-preview-content').replaceChildren();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl=undefined;
  currentBlob=undefined;
  currentFile=undefined;
  for (const id of ['file-preview-open','file-preview-download']) {
    byId(id).disabled=true;
  }
  byId('file-preview-status').textContent='';
}

function initialize() {
  if (initialized) return;
  initialized=true;
  const dialog=byId('file-preview-dialog');
  dialog.addEventListener('close',()=>{ if (!dialog.open) reset(); });
  byId('file-preview-close').onclick=()=>dialog.close();
  byId('file-preview-open').onclick=()=>{
    if (!currentBlob) return;
    // A separate URL keeps the new tab independent of the current modal.
    const url=URL.createObjectURL(currentBlob);
    const link=document.createElement('a');
    link.href=url;
    link.target='_blank';
    link.rel='noopener noreferrer';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),120000);
  };
  byId('file-preview-download').onclick=()=>{
    if (!currentBlob || !currentFile) return;
    const url=URL.createObjectURL(currentBlob);
    const link=document.createElement('a');
    link.href=url;
    link.download=currentFile.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  };
}

export function closeAttachmentPreview() {
  if (byId('file-preview-dialog').open) byId('file-preview-dialog').close();
}

function showStatus(message,state='') {
  const status=byId('file-preview-status');
  status.textContent=message;
  status.dataset.state=state;
}

export async function openAttachmentPreview(file) {
  initialize();
  const dialog=byId('file-preview-dialog');
  reset();
  const controller=new AbortController();
  request=controller;
  const isCurrent=()=>request===controller && dialog.open && !controller.signal.aborted;
  const content=byId('file-preview-content');
  dialog.dataset.kind='';
  byId('file-preview-name').textContent=file.name;
  byId('file-preview-meta').textContent=[types[file.type?.split(';')[0]],Number.isFinite(file.size)?formatSize(file.size):''].filter(Boolean).join(' · ');
  showStatus('Caricamento dell’anteprima…','loading');
  if (!dialog.open) dialog.showModal();
  try {
    const response=await apiFetch('/api/attachments?'+new URLSearchParams({event:file.eventId,id:file.id}),{signal:controller.signal});
    if (!response.ok) {
      const result=await response.json().catch(()=>null);
      throw new Error(result?.error || 'Allegato non disponibile.');
    }
    const blob=await response.blob();
    if (!isCurrent()) return;
    const type=blob.type.split(';')[0].toLowerCase();
    // Restrict inline rendering to the same formats accepted by the upload API.
    if (!Object.hasOwn(types,type)) throw new Error('Formato non supportato per l’anteprima.');
    if (!blob.size) throw new Error('Il file è vuoto.');
    currentBlob=blob;
    currentFile=file;
    objectUrl=URL.createObjectURL(blob);
    byId('file-preview-meta').textContent=types[type]+' · '+formatSize(blob.size);
    byId('file-preview-open').disabled=false;
    byId('file-preview-download').disabled=false;
    showStatus('');
    if (type==='application/pdf') {
      dialog.dataset.kind='pdf';
      const frame=document.createElement('iframe');
      frame.title='Anteprima PDF di '+file.name;
      frame.referrerPolicy='no-referrer';
      frame.src=objectUrl;
      frame.className='file-preview-pdf';
      content.append(frame);
    } else if (type.startsWith('image/')) {
      dialog.dataset.kind='image';
      const image=document.createElement('img');
      image.src=objectUrl;
      image.alt=file.name;
      image.addEventListener('error',()=>{
        if (isCurrent()) showStatus('Immagine non visualizzabile. Puoi scaricarla.','error');
      },{once:true});
      content.append(image);
    } else {
      dialog.dataset.kind='text';
      const text=await blob.slice(0,textLimit).text();
      if (!isCurrent()) return;
      const pre=document.createElement('pre');
      pre.textContent=text;
      content.append(pre);
      if (blob.size>textLimit) showStatus('Anteprima parziale. Apri il file in una nuova scheda per leggere il testo completo.');
    }
  } catch(error) {
    if (isCurrent()) showStatus(error.message,'error');
  }
}
