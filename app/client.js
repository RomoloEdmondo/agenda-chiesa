import {serviceRoleIcon} from './service-role-icons.js';
import {markDialogFormClean} from './dialog-scroll-lock.js';
import {openAttachmentPreview,closeAttachmentPreview} from './attachment-preview.js';
import {activityLabels, mailStates, openAdminPanel, loadDatabasePanel} from './admin-page.js';
import {initChurchTools} from './churchtools-import.js';
import {initSystemStatus} from './system-status.js';
import {agendaPdf,pdfLogoReady} from './agenda-pdf.js';
import {notice} from './toast.js';
import {apiFetch, isAdmin, jsonApi, mayEdit} from './session.js';
import {types, statuses, palette, calendarEventColor} from './event-types.js';
const $ = id => document.getElementById(id);

const agendaNav = document.querySelector('.agenda-nav');
const headerActions = document.querySelector('.top-inner .account-actions');
const mobileNavigation = window.matchMedia('(max-width: 760px), (max-width: 1100px) and (hover: none) and (pointer: coarse)');

function placeAgendaNavigation() {
  if (mobileNavigation.matches) {
    $('protected-app').append(agendaNav);
  } else {
    headerActions.before(agendaNav);
  }
}

placeAgendaNavigation();
mobileNavigation.addEventListener('change', placeAgendaNavigation);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));
const format = (date,options) => new Intl.DateTimeFormat('it-IT',{...options,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format();
const nowMonth = today.slice(0,7);
const nextMonthDate = new Date(nowMonth+'-01T12:00:00Z');
nextMonthDate.setUTCMonth(nextMonthDate.getUTCMonth()+1);
const nextMonth = nextMonthDate.toISOString().slice(0,7);
const pageSize = 25;
let listPage = 1;
const isYear = value => /^(?!0000)\d{4}$/.test(value);
const closed = event => ['Concluso','Annullato'].includes(event.status);
const speakers = event => event.speaker.split(',').map(name=>name.trim()).filter(Boolean);
let events = [];
let eventsLoaded = false;
let month = nowMonth;
let showAll = false;
let view = 'agenda';
let active;
let canSave = false;
let isNewEvent = false;
let editorReadOnly=true;
let editorBaseline='';
const editorFingerprint=()=>JSON.stringify({fields:[...new FormData($('event-form'))],tasks:[...$('task-list').querySelectorAll('.task')].map(row=>({label:row.querySelector('input[type=text]')?.value,done:row.querySelector('input[type=checkbox]')?.checked}))});
function requestEditorClose(){
 if($('save').disabled || $('event-attachments')?.hasAttribute('data-saving')) return;
 if(!editorReadOnly && editorFingerprint()!==editorBaseline){$('unsaved-dialog').showModal();return;}
 $('editor').close();
}
let editorSequence=[];
let onEditorChange;

const option = (value,label=value,selected=false) => '<option value="'+escape(value)+'"'+(selected?' selected':'')+'>'+escape(label)+'</option>';
const dateLabel = event => event.date
  ? format(event.date,{day:'numeric',month:'short',year:'numeric'}) +
    (event.end && event.end !== event.date ? ' – '+format(event.end,{day:'numeric',month:'short',year:'numeric'}) : '')
  : 'Data da confermare';
const eventTime = event => [event.time,event.endTime ?? event.churchtools?.endTime].filter(Boolean).join(' – ');
const sorted = list => [...list].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999') ||
  a.time.localeCompare(b.time) || a.title.localeCompare(b.title,'it'));
const empty = message => '<p class="empty">'+escape(message)+'</p>';
const eventButton = (event, label, className='plain') => '<button type="button" class="'+className+'" data-color="'+eventColor(event)+'" data-event="'+escape(event.id)+'">'+escape(label)+'</button>';

const tentativeDateStatus='Da verificare';
const statusLabel=status=>status===tentativeDateStatus?'Da confermare':status;

function matches(event) {
  const recurrence = $('recurring-filter').value;
  if ((recurrence==='without' && event.seriesId) || (recurrence==='only' && !event.seriesId)) return false;
  const type = $('type-filter').value;
  const period = $('period-filter').value;
  const from = $('from').value;
  const to = $('to').value;
  const end = event.end || event.date;
  if (type && event.type !== type) return false;
  if (period === 'undated') return !event.date || event.status===tentativeDateStatus;
  if (!period) return true;
  if (!event.date) return false;
  if (period === 'future') return end >= today;
  if (period === 'current-month' || period === 'next-month') {
    const selectedMonth = period === 'current-month' ? nowMonth : nextMonth;
    return event.date.slice(0,7) <= selectedMonth && end.slice(0,7) >= selectedMonth;
  }
  if (period === 'past') return end < today;
  if (period === 'custom') return (!from || end >= from) && (!to || event.date <= to) && (!from || !to || from <= to);
  return end >= period+'-01-01' && event.date <= period+'-12-31';
}

const statusBadge = status => status
  ? '<span class="status-badge" data-status="'+escape(status)+'">'+escape(statusLabel(status))+'</span>' : '';

function row(event, team=false) {
  const day = event.date ? Number(event.date.slice(8)) : '–';
  const label = event.date ? format(event.date,{month:'short'}) : 'Data';
  const notes = (team ? [dateLabel(event)] : [event.time,event.speaker]).filter(Boolean).join(' · ');
  const extra = team
    ? (event.responsible ? '<small>Conduzione: '+escape(event.responsible)+'</small>' : '')+
      (event.speaker ? '<small>Relatore: '+escape(event.speaker)+'</small>' : '')+
      statusBadge(event.status)
    : '';
  return '<button type="button" class="event-row" data-color="'+eventColor(event)+'" data-event="'+escape(event.id)+'"><span class="date-tile" aria-hidden="'+(!team)+'"><strong>'+day+'</strong>'+escape(label)+(team && event.time?'<span class="date-tile-time">'+escape(event.time)+'</span>':'')+'</span>'+
    '<span class="row-copy"><span class="row-type" data-color="'+eventColor(event)+'">'+escape(event.type)+'</span><strong>'+escape(event.title)+'</strong>'+(notes?'<small>'+escape(notes)+'</small>':'')+extra+'</span><svg class="action-icon ui-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 6 6 6-6 6"/></svg></button>';
}

function renderCalendar(list) {
  const first = new Date(month+'-01T12:00:00Z');
  const blanks = (first.getUTCDay()+6)%7;
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth()+1,0);
  const count = last.getUTCDate();
  const monthEvents = list.filter(e=>e.date && e.date <= month+'-'+count && (e.end||e.date) >= month+'-01');
  $('month-title').textContent = format(month+'-01',{month:'long',year:'numeric'});
  $('calendar-year').value = Number(month.slice(0,4));
  $('calendar-month').value = month.slice(5);
  syncCalendarMonthPicker();
  $('prev').disabled = month === '0001-01';
  $('next').disabled = month === '9999-12';
  const length = Math.ceil((count+blanks)/7)*7;
  $('days').innerHTML = Array.from({length},(_,index)=>{
    const day = index-blanks+1;
    if (day<1 || day>count) return '<div class="day outside" aria-hidden="true"></div>';
    const date = month+'-'+String(day).padStart(2,'0');
    const chips = monthEvents.filter(e=>e.date<=date && (e.end||e.date)>=date).map(e=>
      '<button type="button" class="chip" data-color="'+eventColor(e)+'" data-event="'+escape(e.id)+'" title="'+escape(e.title)+'" aria-label="'+
      escape(e.title+' · '+format(date,{day:'numeric',month:'long'}))+'">'+escape(e.title)+'</button>').join('');
    const add = canSave ? '<button type="button" class="day-add" data-new-date="'+date+
      '" aria-label="'+escape('Nuovo evento, '+format(date,{day:'numeric',month:'long',year:'numeric'}))+'"></button>' : '';
    return '<div class="day'+(date===today?' today':'')+'">'+add+'<span class="day-number"'+(date===today?' aria-current="date"':'')+'>'+day+'</span>'+chips+'</div>';
  }).join('');
  const listedEvents = monthEvents.filter(event=>!event.seriesId);
  $('month-events').hidden = monthEvents.length>0 && !listedEvents.length;
  $('month-events').innerHTML = listedEvents.length ? listedEvents.map(e=>eventButton(e,Number(e.date.slice(8))+' '+format(e.date,{month:'short'})+' · '+e.title)).join('') : '<span>Nessun appuntamento nel mese selezionato.</span>';
  const tentativeOnly=$('period-filter').value==='undated';
  const upcoming = list.filter(e=>e.date && (tentativeOnly || (e.end||e.date)>=today) && !closed(e));
  const pending = list.filter(e=>!e.date && !closed(e));
  $('upcoming-title').textContent=tentativeOnly?'Date da confermare':'Prossimi appuntamenti';
  const upcomingRows=upcoming.slice(0,showAll?upcoming.length:5).map(e=>row(e)).join('')+pending.map(e=>row(e)).join('');
  $('upcoming').innerHTML = upcomingRows || empty(tentativeOnly?'Nessuna data da confermare con questi filtri.':'Nessun prossimo appuntamento con questi filtri.');
  $('more').hidden = upcoming.length<=5;
  $('more').textContent = showAll?'Mostra meno ↑':'Mostra tutti gli appuntamenti →';
}

function listPagination(total) {
  const pages = Math.ceil(total/pageSize);
  if (pages < 2) return '';
  return '<nav class="list-pagination" aria-label="Paginazione appuntamenti">'+
    '<button type="button" class="plain" data-list-page="'+(listPage-1)+'"'+(listPage===1?' disabled':'')+'><svg class="action-icon ui-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>Indietro</button>'+
    '<span role="status">Pagina '+listPage+' di '+pages+'</span>'+
    '<button type="button" class="plain" data-list-page="'+(listPage+1)+'"'+(listPage===pages?' disabled':'')+'>Avanti<svg class="action-icon ui-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 6 6 6-6 6"/></svg></button></nav>';
}

function preparationWork(event) {
  if (closed(event) || event.status==='Pronto') return null;
  const tasks = (event.tasks || []).map((task,index)=>({...task,index})).filter(task=>!task.done);
  const missing = [];
  if (!event.responsible?.trim()) missing.push('Conduzione da assegnare');
  if (!event.speaker?.trim()) missing.push('Relatore da assegnare');
  return {event,tasks,missing};
}

function renderPrep(list) {
  const cards = list.map(preparationWork).filter(Boolean);
  listPage = Math.min(listPage,Math.max(1,Math.ceil(cards.length/pageSize)));
  const total = cards.reduce((sum,item)=>sum+item.tasks.length,0);
  $('prep').innerHTML = '<div class="panel-head"><div><h2>Da preparare</h2><p class="muted">'+
    cards.length+' appuntamenti da seguire · '+total+' attività aperte</p>'+
    '<p class="prep-work-intro">Qui trovi ciò che richiede ancora attenzione.</p></div></div>'+
    (cards.length ? '<div class="prep-work-list">'+cards.slice((listPage-1)*pageSize,listPage*pageSize).map(({event,tasks,missing})=>{
      const day = event.date ? Number(event.date.slice(8)) : '–';
      const label = event.date ? format(event.date,{month:'short'}) : 'Data';
      return '<article class="prep-work-item" data-prep-card="'+escape(event.id)+'" data-color="'+eventColor(event)+'">'+
        '<div class="prep-work-heading"><span class="date-tile" aria-hidden="true"><strong>'+day+'</strong>'+escape(label)+
        (event.time?'<span class="date-tile-time">'+escape(event.time)+'</span>':'')+'</span>'+
        '<div class="prep-work-copy"><span class="row-type" data-color="'+eventColor(event)+'">'+escape(event.type)+'</span>'+
        eventButton(event,event.title,'plain prep-work-title')+
        '<p class="muted">'+escape(dateLabel(event))+'</p>'+statusBadge(event.status)+
        (event.responsible?'<p class="prep-work-owner">Conduzione: '+escape(event.responsible)+'</p>':'')+
        (event.speaker?'<p class="prep-work-owner">Relatore: '+escape(event.speaker)+'</p>':'')+'</div></div>'+
        (missing.length?'<ul class="prep-work-missing">'+missing.map(label=>'<li>'+escape(label)+'</li>').join('')+'</ul>':'')+
        (tasks.length?'<div class="prep-work-tasks" role="group" aria-label="Attività di '+escape(event.title)+'">'+
          '<p class="prep-work-progress">'+((event.tasks || []).length-tasks.length)+' di '+(event.tasks || []).length+' attività completate</p>'+
          tasks.map(task=>'<div class="prep-work-task"><input type="checkbox" aria-label="Completa attività: '+escape(task.label)+'" data-prep-event="'+escape(event.id)+'" data-prep-task="'+task.index+'"'+
            (!mayEdit() || preparationSaving?' disabled':'')+'><span>'+escape(task.label)+'</span></div>').join('')+'</div>':
          (!missing.length?'<p class="prep-work-review">Verifica i dettagli e aggiorna lo stato nella scheda evento.</p>':''))+
        '</article>';
    }).join('')+'</div>' : '<div class="prep-work-empty"><span aria-hidden="true">✓</span><h3>Nessun appuntamento da preparare</h3><p>Con i filtri selezionati non ci sono attività o verifiche aperte. Tutti gli appuntamenti restano nel Programma.</p></div>')+
    listPagination(cards.length);
}

$('prep').addEventListener('click',event=>{
  if (event.target.closest('input,button,a,select,textarea')) return;
  const card=event.target.closest('[data-prep-card]');
  if (!card) return;
  const item=events.find(item=>item.id===card.dataset.prepCard);
  if (item) openEditor(item);
});

let preparationSaving = false;
let preparationPending = null;
const preparationDialog = $('prep-confirm-dialog');
const preparationConfirm = $('prep-confirm-save');
const preparationCancel = $('prep-confirm-cancel');
const preparationClose = $('prep-confirm-close');
$('prep').addEventListener('change',event=>{
  const input = event.target.closest('input[data-prep-task]');
  if (!input) return;
  input.checked=false;
  const item = events.find(item=>item.id===input.dataset.prepEvent);
  const index = Number(input.dataset.prepTask);
  if (!mayEdit() || preparationSaving || preparationDialog.open || !item?.tasks?.[index] || item.tasks[index].done) return;
  preparationPending={item,index,input};
  $('prep-confirm-description').textContent='Sei sicuro di voler segnare questa attività come completata?';
  preparationConfirm.textContent='Conferma completamento';
  $('prep-confirm-task').textContent=item.tasks[index].label;
  $('prep-confirm-event').textContent=item.title;
  $('prep-confirm-date').textContent=dateLabel(item);
  $('prep-confirm-message').textContent='';
  preparationDialog.showModal();
  preparationCancel.focus();
});
preparationCancel.onclick = preparationClose.onclick = ()=>{ if (!preparationSaving) preparationDialog.close(); };
preparationDialog.addEventListener('cancel',event=>{ if (preparationSaving) event.preventDefault(); });
preparationDialog.addEventListener('close',()=>{
  const input=preparationPending?.input;
  preparationPending=null;
  if (input?.isConnected) input.focus({preventScroll:true});
});
preparationConfirm.onclick = async ()=>{
  if (!mayEdit() || preparationSaving || !preparationPending) return;
  const {item,index}=preparationPending;
  preparationSaving=true;
  preparationConfirm.disabled=preparationCancel.disabled=preparationClose.disabled=true;
  preparationConfirm.setAttribute('aria-busy','true');
  $('prep-confirm-message').textContent='Salvataggio in corso…';
  const tasks = item.tasks.map((task,i)=>i===index?{...task,done:!task.done}:task);
  try {
    const response = await apiFetch('/api/events',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...item,tasks})});
    const saved = await response.json();
    if (!response.ok) throw new Error(saved.error || 'Salvataggio non riuscito.');
    events = events.map(event=>event.id===saved.id?saved:event);
    preparationDialog.close();
    preparationSaving=false;
    render();
    if($('editor').open && active?.id===saved.id){active=saved;renderEditor(false);positionEventNavigation();}
    const heading=$('prep').querySelector('h2');
    if (heading && !$('editor').open) { heading.tabIndex=-1; heading.focus({preventScroll:true}); }
    notice(tasks[index].done?'Attività completata.':'Attività riaperta.');
  } catch(error) {
    $('prep-confirm-message').textContent=error.message || 'Impossibile completare l’attività. Riprova.';
  } finally {
    preparationSaving=false;
    preparationConfirm.disabled=preparationCancel.disabled=preparationClose.disabled=false;
    preparationConfirm.removeAttribute('aria-busy');
  }
};

async function copyAgendaLink(url) {
  try { await navigator.clipboard.writeText(url); notice('Link copiato. Si apre per chi ha accesso all’agenda.'); }
  catch { window.prompt('Copia il link dell’agenda',url); }
}

function pdfEvent(event) {
  return {title:event.title,fields:[
    ['Tipo evento',event.type],['Data',dateLabel(event)],['Orario',eventTime(event)],
    ['Luogo',event.place || churchPlace],['Stato preparazione',statusLabel(event.status)],
    ['Guida/Conduzione',event.responsible],['Relatore',event.speaker],
    ['Descrizione',event.description],['Materiali e link',event.materials],
    ['Checklist',event.tasks.map(task=>(task.done?'[Completata] ':'[Da fare] ')+task.label).join('\n')]
  ]};
}

function makeAgendaFile(title,fileName,events,single) {
  return new File([agendaPdf(title,events.map(pdfEvent),{single})],fileName,{type:'application/pdf'});
}

async function sharePdf(title,fileName,events,{preview=false,single=false}={}) {
  let file;
  try {
    const ready = pdfLogoReady();
    if (ready) await ready;
    file = makeAgendaFile(title,fileName,events,single);
  } catch {
    notice('Impossibile preparare il PDF. Riprova tra poco.','error');
    return;
  }
  if (!preview && navigator.canShare?.({files:[file]}) && typeof navigator.share==='function') {
    try { await navigator.share({files:[file],title}); return; }
    catch (error) { if (error.name==='AbortError') return; }
  }
  openPdfFile(file,preview);
}

function openPdfFile(file,preview=false) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href=url;
  if (preview) { link.target='_blank'; link.rel='noopener'; }
  else link.download=file.name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function filteredProgramTitle() {
  const period=$('period-filter').value;
  const type=$('type-filter').selectedOptions[0]?.textContent || '';
  let scope='Tutti gli appuntamenti';
  if(period==='current-month' || period==='next-month') {
    scope=format((period==='current-month'?nowMonth:nextMonth)+'-01',{month:'long',year:'numeric'});
  } else if(period==='custom') {
    const from=$('from').value,to=$('to').value;
    scope=[from?'dal '+format(from,{day:'numeric',month:'short',year:'numeric'}):'',
      to?'al '+format(to,{day:'numeric',month:'short',year:'numeric'}):''].filter(Boolean).join(' ') || 'Intervallo personalizzato';
  } else if(period==='future') scope='Dal '+format(today,{day:'numeric',month:'short',year:'numeric'});
  else if(period==='past') scope='Appuntamenti passati';
  else if(period==='undated') scope='Date da confermare';
  return ['Programma',scope,$('type-filter').value?type:'',
    $('recurring-filter').value==='without'?'Senza eventi ricorrenti':''].filter(Boolean).join(' · ');
}


function descriptionUrls(value) {
  const source=String(value || '');
  const matches=[];
  for(const match of source.matchAll(/(?:https?:\/\/|www\.)[^\s<>"'\u201c\u201d]+/gi)) {
    let label=match[0].replace(/[.,;:!?\u2026]+$/g,'');
    for(const [open,close] of [['(',')'],['[',']'],['{','}']]) {
      while(label.endsWith(close) && label.split(close).length>label.split(open).length) label=label.slice(0,-1);
    }
    try {
      const url=new URL(/^www\./i.test(label)?'https://'+label:label);
      if(!['http:','https:'].includes(url.protocol) || !url.hostname) continue;
      matches.push({label,href:url.href,index:match.index});
    } catch {}
  }
  return matches;
}

function descriptionLinkMarkup(link) {
  return '<a href="'+escape(link.href)+'" target="_blank" rel="noopener noreferrer">'+escape(link.label)+'</a>';
}

function linkedDescription(value) {
  const source=String(value || '');
  let result='',offset=0;
  for(const link of descriptionUrls(source)) {
    result+=escape(source.slice(offset,link.index))+descriptionLinkMarkup(link);
    offset=link.index+link.label.length;
  }
  return result+escape(source.slice(offset));
}

function updateDescriptionLinks() {
  const input=$('event-form').elements.description;
  const target=$('description-links');
  if(!input || !target) return;
  const unique=[...new Map(descriptionUrls(input.value).map(link=>[link.href,link])).values()];
  target.hidden=!unique.length;
  target.innerHTML=unique.length?'<span class="description-links-label">Link nella descrizione</span>'+
    unique.map(link=>descriptionLinkMarkup(link)).join(''):'';
}

const programExport = $('program-export-dialog');
const programExportForm = $('program-export-form');
const programExportTypes = $('program-export-types');
const programExportButton = $('program-export-download');
const programExportCount = $('program-export-count');
let exportingProgram = false;
const defaultProgramType = type => !/^consiglio$/i.test(type.trim());

function defaultProgramPeriod() {
  const from = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format();
  return {from,to:(Number(from.slice(0,4))+1)+'-12-31'};
}

async function makeProgramPdf(items,from,to) {
  const {annualProgramPdf} = await import('./annual-program-pdf.mjs');
  const filename = 'programma-ruchheim-'+from+'_'+to+'.pdf';
  return new File([annualProgramPdf(items,{from,to})],filename,{type:'application/pdf'});
}

function eventsForProgramExport(from,to,recurring,types) {
  return sorted(events.filter(event=>event.date && event.date<=to && (event.end || event.date)>=from &&
    (recurring || !event.seriesId) && types.has(event.type)));
}

function updateProgramExport() {
  const {from,to,recurring} = programExportForm.elements;
  to.min = from.value;
  const valid = from.value && to.value && to.value>=from.value;
  const selected = new Set([...programExportTypes.querySelectorAll('input:checked')].map(input=>input.value));
  const items = valid ? eventsForProgramExport(from.value,to.value,recurring.checked,selected) : [];
  programExportCount.textContent = !valid ? 'Scegli un intervallo di date valido.' :
    items.length === 1 ? '1 appuntamento da esportare' : items.length+' appuntamenti da esportare';
  programExportButton.disabled = exportingProgram || !items.length;
  return items;
}

function openProgramExport() {
  const {from,to} = defaultProgramPeriod();
  programExportForm.elements.from.value = from;
  programExportForm.elements.to.value = to;
  programExportForm.elements.recurring.checked = false;
  const types = [...new Set(events.map(event=>event.type))].sort((a,b)=>a.localeCompare(b,'it'));
  programExportTypes.replaceChildren(...types.map(type=>{
    const label = document.createElement('label');
    label.className = 'program-export-check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = type;
    input.checked = defaultProgramType(type);
    label.append(input, type || 'Senza tipo');
    return label;
  }));
  updateProgramExport();
  programExport.showModal();
}

function setProgramExportTypes(checked) {
  for (const input of programExportTypes.querySelectorAll('input')) input.checked = checked;
  updateProgramExport();
}
$('program-export-select-all').onclick = () => setProgramExportTypes(true);
$('program-export-clear-all').onclick = () => setProgramExportTypes(false);
programExportForm.addEventListener('input',updateProgramExport);
programExportForm.onsubmit = async event => {
  event.preventDefault();
  if (programExportButton.disabled) return;
  const items = updateProgramExport();
  if (!items.length) return;
  const from = programExportForm.elements.from.value;
  const to = programExportForm.elements.to.value;
  exportingProgram = true;
  programExportButton.disabled = true;
  try {
    openPdfFile(await makeProgramPdf(items,from,to));
    programExport.close();
  } catch {
    programExportCount.textContent = 'Impossibile preparare il PDF. Riprova tra poco.';
    programExportButton.disabled = false;
  } finally { exportingProgram = false; }
};

function renderTeam(list) {
  $('team').innerHTML = '<div class="panel-head"><div><p class="muted programme-summary">'+list.length+' appuntamenti · Christliche Gemeinde Ruchheim</p></div>'+
    '<div class="team-actions"><button type="button" class="primary action-with-icon team-export" id="open-program-export"><svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/></svg>Esporta programma</button><details class="team-sharing"><summary class="plain action-with-icon"><svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3m-4 4 4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>Condividi <svg class="action-icon ui-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div class="team-sharing-options"><button type="button" class="plain" id="share-team"><svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10l-7-7Zm0 0v7h7M8 14h8m-8 3h5"/></svg>Condividi PDF</button><button type="button" class="plain" id="copy-link"><svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2"/></svg>Copia link</button><button type="button" class="plain" id="print"><svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-3"/><path d="M7 14h10v7H7z"/></svg>Stampa / PDF</button></div></details></div></div>'+
    (list.slice((listPage-1)*pageSize,listPage*pageSize).map(event=>row(event,true)).join('') || empty('Nessun appuntamento con questi filtri.'))+listPagination(list.length);
  $('open-program-export').onclick = openProgramExport;
  const sharing = $('team').querySelector('.team-sharing');
  sharing.addEventListener('click',event=>{
    if (!event.target.closest('button')) return;
    sharing.open = false;
    sharing.querySelector('summary').focus();
  });
  const teamLink = () => {
    const link = new URL(location.pathname,location.origin);
    for (const id of ['type-filter','period-filter','from','to','recurring-filter']) {
      if (id==='period-filter' || $(id).value) link.searchParams.set(id,$(id).value);
    }
    link.hash = 'team';
    return link.href;
  };
  $('share-team').onclick = () => sharePdf(filteredProgramTitle(),'programma-ruchheim.pdf',list);
  $('copy-link').onclick = () => copyAgendaLink(teamLink());
  $('print').onclick = () => sharePdf(filteredProgramTitle(),'programma-ruchheim.pdf',list,{preview:true});
}

function renderPreparationBadge() {
  if (!eventsLoaded) return;
  const count = events.filter(event=>event.date && (event.end || event.date)>=today && preparationWork(event)).length;
  const badge = $('sidebar-prep-count');
  badge.hidden = false;
  badge.textContent = count;
  badge.dataset.empty = String(count===0);
  badge.title = count+' appuntamenti da preparare o verificare, da oggi in poi';
  badge.parentElement.setAttribute('aria-label','Da preparare, '+badge.title);
}

function render() {
  renderPreparationBadge();
  const list = sorted(events.filter(matches));
  listPage = Math.min(listPage,Math.max(1,Math.ceil(list.length/pageSize)));
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-current',!['services','groups','admin','external-speakers'].includes(document.body.dataset.page) && b.dataset.view===view));
  for (const name of ['agenda','prep','team']) $(name).hidden = name!==view;
  $('new-event').hidden = view!=='agenda' || !mayEdit();
  $('team-filter-presets').hidden = false;
  $('team-filter-presets').querySelector('.filter-presets').hidden = view!=='team';
  const recurringVisible = $('recurring-filter').value!=='without';
  $('recurring-toggle').setAttribute('aria-pressed',String(recurringVisible));
  $('recurring-toggle').querySelector('.recurring-toggle-state').textContent = recurringVisible ? '✓' : '−';
  document.querySelectorAll('[data-period-preset]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.periodPreset===$('period-filter').value)));
  $('date-filters').hidden = $('period-filter').value!=='custom';
  $('reset').classList.toggle('filters-idle', !$('type-filter').value && !$('period-filter').value && !$('recurring-filter').value);
  const titles = {
    agenda:['Agenda della comunità','Appuntamenti e preparazione del programma della comunità.'],
    prep:['Da preparare','Attività aperte e responsabilità da definire.'],
    team:['Appuntamenti in programma','Programma della comunità.']
  };
  $('page-title').textContent = titles[view][0];
  $('page-subtitle').textContent = titles[view][1];
  if (view==='agenda') renderCalendar(list);
  if (view==='prep') renderPrep(list);
  if (view==='team') renderTeam(list);
}



let catalog = [];
let catalogKind;
const catalogName = entry => [entry.firstName,entry.lastName].filter(Boolean).join(' ');
const nameKey = value => value.trim().normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('it');

const eventColor = event => calendarEventColor(event, catalog);
const typeColor = name => eventColor({type:name});

const colorOptions = selected => Object.entries(palette).map(([id,label])=>option(id,label,id===selected)).join('');


function mountColorChoices(root) {
  root.querySelectorAll('select[name="color"]').forEach(select=>{
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'color';
    input.value = select.value;
    input.defaultValue = select.value;
    input.disabled = select.disabled;
    const picker = document.createElement('details');
    picker.className = 'visual-color-picker';
    const summary = document.createElement('summary');
    summary.setAttribute('aria-label','Scegli colore');
    const grid = document.createElement('div');
    grid.className = 'catalog-palette';
    grid.setAttribute('role','group');
    grid.setAttribute('aria-label','Colori disponibili');
    const values = [...select.options].map(option=>({value:option.value,label:option.textContent}));
    const paint = () => {
      summary.innerHTML = '<span class="color-swatch vivid-swatch" data-color="'+(input.value || 'auto')+'" aria-hidden="true"></span><svg class="action-icon ui-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
      summary.setAttribute('aria-label','Colore: '+(palette[input.value] || 'Colore del tipo'));
      grid.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.colorValue===input.value)));
    };
    for (const {value,label} of values) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'icon-button';
      button.dataset.colorValue = value;
      button.setAttribute('aria-label',label);
      button.title = label;
      button.innerHTML = '<span class="color-swatch vivid-swatch" data-color="'+(value || 'auto')+'" aria-hidden="true"></span>';
      button.onclick = () => {
        input.value = value;
        paint();
        input.dispatchEvent(new Event('change',{bubbles:true}));
        picker.open = false;
        summary.focus();
      };
      grid.append(button);
    }
    picker.append(summary,grid);
    select.replaceWith(input,picker);
    paint();
    input.form?.addEventListener('reset',()=>{
      queueMicrotask(()=>{ input.value = input.defaultValue; picker.open = false; paint(); });
    });
  });
}

function catalogNames(kind) {
  const entries = catalog.filter(entry=>entry.kind===kind);
  const names = kind==='type' ? [...types,...events.map(event=>event.type)] : [];
  const byKey = new Map(names.filter(Boolean).map(name=>[nameKey(name),name]));
  for (const entry of entries) {
    const name = catalogName(entry);
    if (entry.removed) byKey.delete(nameKey(name));
    else byKey.set(nameKey(name),name);
  }
  return [...byKey.values()].sort((a,b)=>a.localeCompare(b,'it'));
}

function fillTypes(selected=$('type-filter').value) {
  const filter = $('type-filter');
  const names = [...new Set([...catalogNames('type'),...events.map(event=>event.type).filter(Boolean)])]
    .sort((a,b)=>a.localeCompare(b,'it'));
  filter.innerHTML = option('','Tutti i tipi')+names.map(name=>option(name)).join('');
  filter.value = names.includes(selected) ? selected : '';
}

function catalogColorPicker(name) {
  const selected = typeColor(name);
  return '<details class="catalog-color" data-color-type="'+escape(name)+'">'+
    '<summary aria-label="Colore di '+escape(name)+': '+palette[selected]+'">'+
    '<span class="color-swatch" data-color="'+selected+'" aria-hidden="true"></span><svg class="action-icon ui-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>'+
    '<div class="catalog-palette" role="group" aria-label="Scegli colore">'+
    Object.entries(palette).map(([color,label])=>'<button type="button" class="icon-button" data-pick-color="'+color+
      '" aria-label="'+label+'" aria-pressed="'+(selected===color)+'" title="'+label+
      '"><span class="color-swatch" data-color="'+color+'" aria-hidden="true"></span></button>').join('')+'</div></details>';
}

let catalogPreviousName = '';
let emailSpeaker = '';
let emailRequest = 0;

function catalogIcon(action,name,label,icon) {
  return '<button type="button" class="plain catalog-icon" data-'+action+'="'+escape(name)+
    '" aria-label="'+label+' · '+escape(name)+'" title="'+label+'">'+icon+'</button>';
}

function renderCatalog() {
  const names = catalogNames(catalogKind);
  $('catalog-list').innerHTML = names.length ? names.map(name=>'<li class="account-row"><span>'+escape(name)+
    '</span><div class="catalog-actions">'+(catalogKind==='type' ? (isAdmin() ? catalogColorPicker(name) :
      '<span class="color-swatch" data-color="'+typeColor(name)+'" aria-label="'+palette[typeColor(name)]+'"></span>') : '')+
    catalogIcon('catalog-history',name,catalogKind==='speaker' ? 'Ultimi incarichi' : 'Ultimi eventi','<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2"/></svg>')+
    (isAdmin() ? catalogIcon('catalog-rename',name,'Modifica nome','<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/></svg>') : '')+
    (isAdmin() && catalogKind==='speaker' ? catalogIcon('speaker-email',name,'Indirizzo email','<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>') : '')+
    (isAdmin() ? '<button type="button" class="icon-button delete-icon" data-remove="'+escape(name)+
    '" aria-label="Rimuovi '+escape(name)+'" title="Rimuovi '+escape(name)+'"></button>' : '')+'</div></li>').join('')
    : '<li class="muted">Nessuna voce presente.</li>';
}

function updateCatalog(entry) {
  catalog = catalog.filter(item=>item.kind!==entry.kind || nameKey(catalogName(item))!==nameKey(catalogName(entry)));
  catalog.push(entry);
  fillTypes();
  render();
  renderCatalog();
}

function catalogBusy(busy) {
  $('catalog-save').disabled = $('catalog-add').disabled = $('catalog-cancel').disabled = busy;
  $('catalog-dialog').querySelector('[method="dialog"] button').disabled = busy;
  $('catalog-list').querySelectorAll('button,select').forEach(control=>control.disabled=busy);
}

$('catalog-list').onclick = async event => {
  const historyButton = event.target.closest('[data-catalog-history]');
  if (historyButton) {
    const kind = catalogKind, dialog = $('catalog-dialog');
    historyButton.disabled = true;
    try {
      const {openCatalogHistory} = await import('./services.js');
      await openCatalogHistory(kind,historyButton.dataset.catalogHistory,openServicesEvent,
        () => dialog.open && !$('editor').open && !$('services-history-dialog').open && catalogKind===kind && historyButton.isConnected);
    } catch (error) {
      $('catalog-message').textContent = error.message;
    } finally { historyButton.disabled = $('catalog-save').disabled; }
    return;
  }
  if (!isAdmin() || $('catalog-save').disabled) return;
  const rename = event.target.closest('[data-catalog-rename]');
  if (rename) {
    showCatalogForm(rename.dataset.catalogRename);
    return;
  }
  const emailButton = event.target.closest('[data-speaker-email]');
  if (emailButton) {
    const form = $('catalog-email-form');
    const request = ++emailRequest;
    form.hidden = true;
    $('catalog-message').textContent = 'Caricamento indirizzo…';
    try {
      const result = await jsonApi('/api/service-settings');
      if (request !== emailRequest || catalogKind !== 'speaker') return;
      emailSpeaker = emailButton.dataset.speakerEmail;
      hideCatalogForm();
      $('catalog-email-name').textContent = emailSpeaker;
      form.elements.email.value = (result.contacts ?? []).find(contact => contact.name === nameKey(emailSpeaker))?.email || '';
      markDialogFormClean(form);
      form.hidden = false;
      form.elements.email.focus();
      $('catalog-message').textContent = '';
    } catch (error) {
      if (request === emailRequest) $('catalog-message').textContent = error.message;
    }
    return;
  }
  const swatch = event.target.closest('[data-pick-color]');
  if (swatch && !$('catalog-save').disabled) {
    const picker = swatch.closest('[data-color-type]');
    const name = picker.dataset.colorType;
    const color = swatch.dataset.pickColor;
    if (color===typeColor(name)) {
      picker.open = false;
      picker.querySelector('summary').focus();
      return;
    }
    catalogBusy(true);
    try {
      updateCatalog(await jsonApi('/api/catalog',{kind:'type',action:'color',firstName:name,color}));
      $('catalog-message').textContent = 'Colore salvato.';
      [...$('catalog-list').querySelectorAll('[data-color-type]')]
        .find(item=>item.dataset.colorType===name)?.querySelector('summary').focus({preventScroll:true});
    } catch (error) {
      $('catalog-message').textContent = error.message;
    } finally {
      catalogBusy(false);
    }
    return;
  }
  const button = event.target.closest('button[data-remove]');
  if (!button || $('catalog-save').disabled) return;
  const name = button.dataset.remove;
  if (!window.confirm('Rimuovere «'+name+'» dalle scelte? Gli eventi già salvati conserveranno il valore.')) return;
  catalogBusy(true);
  try {
    updateCatalog(await jsonApi('/api/catalog',{kind:catalogKind,firstName:name,remove:true}));
    $('catalog-message').textContent = 'Voce rimossa.';
    $('catalog-add').focus();
  } catch (error) {
    $('catalog-message').textContent = error.message;
  } finally {
    catalogBusy(false);
  }
};

function hideCatalogEmail() {
  emailRequest++;
  $('catalog-email-form').hidden = true;
}

$('catalog-email-cancel').onclick = hideCatalogEmail;
$('catalog-email-form').onsubmit = async event => {
  event.preventDefault();
  if (!isAdmin() || !emailSpeaker) return;
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  catalogBusy(true);
  try {
    await jsonApi('/api/service-settings', {kind:'speaker',name:emailSpeaker,email:form.elements.email.value.trim()});
    hideCatalogEmail();
    $('catalog-message').textContent = 'Indirizzo aggiornato.';
  } catch (error) {
    $('catalog-message').textContent = error.message;
  } finally {
    submit.disabled = false;
    catalogBusy(false);
  }
};

function hideCatalogForm() {
  const form = $('catalog-form');
  form.reset();
  form.hidden = true;
  catalogPreviousName = '';
  $('catalog-add').setAttribute('aria-expanded','false');
}

function showCatalogForm(name='') {
  hideCatalogEmail();
  hideCatalogForm();
  const form = $('catalog-form');
  catalogPreviousName = name;
  $('catalog-rename-note').hidden = !name;
  if (name) {
    const entry = catalog.find(item=>item.kind===catalogKind && !item.removed && nameKey(catalogName(item))===nameKey(name));
    form.elements.firstName.value = entry?.firstName ?? name;
    form.elements.lastName.value = entry?.lastName ?? '';
  }
  // The color remains editable from the type's swatch.
  $('catalog-color-label').hidden = Boolean(name) || catalogKind==='speaker';
  form.elements.color.disabled = $('catalog-color-label').hidden;
  $('catalog-message').textContent = '';
  markDialogFormClean(form);
  form.hidden = false;
  $('catalog-add').setAttribute('aria-expanded','true');
  form.elements.firstName.focus();
}

function openCatalog(kind) {
  if(kind==='speaker' && !mayEdit())return;
  hideCatalogEmail();
  catalogKind = kind;
  $('catalog-dialog').dataset.catalogKind=kind;
  $('catalog-add').hidden = !isAdmin();
  const isSpeaker = kind==='speaker';
  $('catalog-menu').open = false;
  $('catalog-title').textContent = isSpeaker ? 'Relatori' : 'Tipi di evento';
  $('catalog-first-label').textContent = isSpeaker ? 'Nome' : 'Nome del tipo di evento';
  $('catalog-last-label').hidden = !isSpeaker;
  $('catalog-color-label').hidden = isSpeaker;
  $('catalog-form').elements.color.disabled = isSpeaker;
  const oldColor = $('catalog-form').elements.color;
  const colorSelect = document.createElement('select');
  colorSelect.name = 'color';
  colorSelect.disabled = isSpeaker;
  colorSelect.innerHTML = colorOptions('gray');
  $('catalog-color-label').querySelector('.visual-color-picker')?.remove();
  oldColor.replaceWith(colorSelect);
  $('catalog-form').elements.lastName.required = isSpeaker;
  $('catalog-form').reset();
  mountColorChoices($('catalog-form'));
  hideCatalogForm();
  $('catalog-message').textContent = '';
  renderCatalog();
  $('catalog-dialog').showModal();
}

document.querySelectorAll('[data-catalog]').forEach(button=>{
  button.onclick = () => openCatalog(button.dataset.catalog);
});
$('catalog-add').onclick = () => { if (isAdmin()) showCatalogForm(); };
$('catalog-cancel').onclick = () => { hideCatalogForm(); $('catalog-add').focus(); };
$('catalog-dialog').addEventListener('cancel',event=>{
  if ($('catalog-save').disabled) event.preventDefault();
});
$('catalog-form').onsubmit = async event => {
  event.preventDefault();
  if (!isAdmin()) return;
  if ($('catalog-save').disabled) return;
  const form = event.currentTarget;
  const data = {kind:catalogKind,...Object.fromEntries(new FormData(form))};
  const label = catalogName({...data,lastName:catalogKind==='speaker' ? data.lastName : ''});
  const previous = catalogPreviousName;
  if (catalogNames(catalogKind).some(name=>nameKey(name)===nameKey(label) && nameKey(name)!==nameKey(previous))) {
    $('catalog-message').textContent = 'Questa voce è già presente.';
    return;
  }
  catalogBusy(true);
  $('catalog-message').textContent = '';
  try {
    if (previous && catalogKind==='type') data.color = typeColor(previous);
    const entry = await jsonApi(previous ? '/api/catalog/rename' : '/api/catalog',
      previous ? {...data,previousName:previous} : data);
    hideCatalogForm();
    $('catalog-add').focus();
    if (previous) {
      if (nameKey(previous)!==nameKey(label)) {
        catalog = catalog.filter(item=>item.kind!==catalogKind || nameKey(catalogName(item))!==nameKey(previous));
        catalog.push({kind:catalogKind,firstName:previous,removed:true});
      }
      try {
        events = await jsonApi('/api/events');
      } catch {
        $('catalog-message').textContent = 'Nome salvato. Ricarica l’agenda per vedere gli eventi aggiornati.';
        updateCatalog(entry);
        return;
      }
    }
    updateCatalog(entry);
    $('catalog-message').textContent = previous ? 'Nome aggiornato anche negli eventi.' : 'Voce aggiunta.';
  } catch (error) {
    $('catalog-message').textContent = error.message;
  } finally {
    catalogBusy(false);
  }
};

const fields = [
  ['title','Titolo','text'],['type','Tipo evento','suggestions'],['date','Data','date'],
  ['end','Data fine','date'],['time','Orario','time'],['endTime','Ora fine','time'],['place','Luogo','text'],
  ['responsible','Conduzione','suggestions'],['speaker','Relatore','suggestions'],
  ['status','Stato preparazione','select'],['description','Descrizione','textarea']
];

const churchAddress = 'Oggersheimer Str. 2, 67071 Ludwigshafen';
const churchPlace = 'CG-Ruchheim OggerscheimerStr. 2 67071 Ludwigshafen';
const isChurchPlace = value => !value || [
  churchPlace, 'Christliche Gemeinde Ruchheim', 'Christliche Gemeinde Ruchheim · '+churchAddress
].some(name=>name.toLowerCase()===value.trim().toLowerCase());
const churchMap = 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(churchAddress);

function openEditor(event, editing=!event, date='', context) {
  onEditorChange = context?.onChange;
  isNewEvent = !event;
  active = event || {id:crypto.randomUUID(),revision:0,title:'',type:'',status:'Da preparare',date,end:'',time:'',endTime:'',place:'',speaker:'',responsible:'',description:'',materials:'',tasks:[{label:'Definire i responsabili',done:false}]};
  active={...active,endTime:active.endTime ?? active.churchtools?.endTime ?? ''};
  editorSequence=context?.sequence ?? sorted(events.filter(matches));
  if(event && !editorSequence.some(e=>e.id===event.id)) editorSequence=sorted(events);
  renderEditor(editing);
  $('event-title').autofocus = !event && editing && canSave;
  $('close-editor').autofocus = !$('event-title').autofocus;
  $('editor').showModal();
  $('details').scrollTop = 0;
  requestAnimationFrame(positionEventNavigation);
}

export function openServicesEvent(event, sequence, onChange) {
  canSave = mayEdit();
  openEditor(event, false, '', {sequence,onChange});
}

$('editor').addEventListener('close',closeAttachmentPreview);

function setupAttachments(readOnly) {
  const section = $('event-attachments');
  const eventId = active.id;
  const list = section.querySelector('ul');
  const status = section.querySelector('[role="status"]');
  const input = section.querySelector('input');
  const connected = () => section.isConnected && $('editor').open;
  const path = (params={}) => '/api/attachments?'+new URLSearchParams({event:eventId,...params});
  const formatSize = size => size>=1024*1024
    ? (size/(1024*1024)).toLocaleString('it-IT',{maximumFractionDigits:1})+' MB'
    : Math.max(1,Math.round(size/1024))+' KB';
  let loaded = false;
  let busy = false;
  let filesById=new Map();

  function setBusy(value) {
    busy = value;
    section.querySelectorAll('button,input').forEach(control=>{ control.disabled = value; });
  }

  const fileDetails = section.closest('details');
  async function refresh(openWhenPopulated=false) {
    const files = await jsonApi(path());
    if (!connected()) return;
    filesById=new Map(files.map(file=>[file.id,file]));
    list.innerHTML = files.map(file=>
      '<li><button class="plain attachment-name" type="button" data-preview-file="'+escape(file.id)+'">'+
      '<svg class="action-icon attachment-file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v5h5M9 13h6m-6 4h6"/></svg><span>'+escape(file.name)+'</span><small>'+formatSize(file.size)+'</small><svg class="action-icon attachment-eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></svg></button>'+
      (readOnly?'':'<button type="button" class="icon-button delete-icon" data-remove-file="'+escape(file.id)+
      '" aria-label="Rimuovi '+escape(file.name)+'"></button>')+'</li>').join('');
    status.textContent = files.length ? '' : 'Nessun allegato.';
    const count=fileDetails.querySelector('.attachment-count');
    if(count) count.textContent=files.length+' file';
    loaded = true;
    if (openWhenPopulated && files.length) fileDetails.open = true;
  }

  async function run(action,mutating=false) {
    if (busy) return;
    if (mutating) section.setAttribute('data-saving','');
    setBusy(true);
    status.textContent = 'Caricamento…';
    try { await action(); }
    catch (error) { status.textContent = error.message; }
    finally { setBusy(false); section.removeAttribute('data-saving'); }
  }

  fileDetails.addEventListener('toggle',event=>{
    if (event.currentTarget.open && !loaded && !isNewEvent && connected()) run(refresh);
  });

  if (!isNewEvent) run(()=>refresh(true));

  if (input) input.onchange = () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > 5*1024*1024) {
      status.textContent = 'Il file supera 5 MB.';
      return;
    }
    run(async ()=>{
      const response = await apiFetch(path({name:file.name}),{
        method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file
      });
      if (!response.ok) throw new Error((await response.json()).error || 'Caricamento non riuscito.');
      if (connected()) await refresh();
    },true);
  };

  list.onclick = event=>{
    const button = event.target.closest('button');
    if (!button || busy) return;
    if (button.dataset.removeFile) {
      if (!confirm('Rimuovere questo allegato?')) return;
      run(async ()=>{
        const response = await apiFetch(path({id:button.dataset.removeFile}),{
          method:'DELETE',headers:{'Content-Type':'application/json'}
        });
        if (!response.ok) throw new Error((await response.json()).error || 'Rimozione non riuscita.');
        if (!connected()) return;
        await refresh();
      },true);
      return;
    }
    const file=filesById.get(button.dataset.previewFile);
    if (file && connected()) openAttachmentPreview({...file,eventId});
  };
}

const detailIconPaths={
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  location:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.4"/>',
  external:'<path d="M13 5h6v6m0-6-9 9M10 6H5v13h13v-5"/>',
  user:'<circle cx="12" cy="7" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  microphone:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-4 0h8"/>',
  document:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
  attachment:'<path d="m8 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9"/>',
  checklist:'<rect x="3" y="4" width="18" height="17" rx="2"/><path d="m7 12 3 3 8-8"/>',
  verify:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  prepare:'<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3h6v2M9 11h6m-6 4h6"/>',
  progress:'<path d="M12 3a9 9 0 1 0 9 9M12 7v5l3 2M17 3v4h4"/>',
  ready:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  done:'<path d="m3 12 4 4 8-8m-3 8 3 3 6-7"/>',
  cancelled:'<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>'
};
const detailIcon=name=>'<svg class="detail-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+detailIconPaths[name]+'</svg>';
const detailStatusIcons={'Da verificare':'verify','Da preparare':'prepare','In corso':'progress','Pronto':'ready','Concluso':'done','Annullato':'cancelled'};

function renderEditor(editing) {
  closeAttachmentPreview();
  const readOnly = !editing || !canSave;
  editorReadOnly=readOnly;
  const place = isChurchPlace(active.place) ? churchPlace : active.place;
  const attachments = '<section id="event-attachments" aria-label="Allegati">'+
    (isNewEvent ? '<p class="muted">Salva l’evento per aggiungere allegati.</p>'
      : readOnly ? '' : '<label>Carica allegato · max 5 MB<span class="file-picker"><input type="file" accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.txt,.csv,.md"><span class="file-picker-action" aria-hidden="true"><svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 11.5-8.3 8.3a5 5 0 0 1-7.1-7.1l9.1-9.1a3.3 3.3 0 0 1 4.7 4.7l-9.2 9.2a1.7 1.7 0 0 1-2.4-2.4l8.4-8.4"/></svg><span>Scegli file</span></span></span></label>')+
    '<p class="muted" role="status"></p><ul></ul></section>';
  $('edit-event').hidden = !readOnly || !canSave;
  const editorLabel = $('editor-label');
  editorLabel.hidden = readOnly;
  editorLabel.textContent = isNewEvent ? 'Nuovo evento' : 'Modifica evento';
  $('editor').setAttribute('aria-labelledby',readOnly ? 'edit-title' : 'editor-label');
  const importMark=$('event-import-mark');
  importMark.hidden=!active.churchtools;
  const importedAt=active.churchtools?.importedAt;
  const importedDate=importedAt ? new Date(importedAt) : null;
  const importTip=importedDate && Number.isFinite(importedDate.getTime()) ? 'Importato da ChurchTools il '+new Intl.DateTimeFormat('it-IT',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(importedDate) : 'Importato da ChurchTools';
  importMark.dataset.tooltip=importTip;
  importMark.setAttribute('aria-label',importTip);
  $('edit-title').textContent = active.title || 'Nuovo evento';
  $('edit-title').hidden = !readOnly;
  const title = $('event-title');
  title.hidden = title.disabled = readOnly;
  title.value = active.title;
  $('form-message').textContent = '';
  $('save').hidden = readOnly;
  $('delete-event').hidden = readOnly || isNewEvent;
  $('event-mail').hidden = !canSave || isNewEvent;
  $('event-sharing').hidden = isNewEvent;
  $('event-sharing').open = false;
  const typeSlot = $('editor-type');
  $('editor').classList.toggle('event-preview',readOnly);
  updateEventNavigation();
  const fieldIcons = {"date":"<svg class=\"action-icon\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M16 3v4M8 3v4M3 10h18\"/></svg>","time":"<svg class=\"action-icon\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/></svg>","place":"<svg class=\"action-icon\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z\"/><circle cx=\"12\" cy=\"10\" r=\"2.4\"/></svg>"};

  function previewField(key) {
    if (key==='description') {
      const description = String(active.description ?? '').trim();
      const longDescription = description.length > 200 || description.split('\n').length > 4;
      const expanded = description && (!mobileNavigation.matches || !longDescription);
      return '<details class="event-description"'+(expanded?' open':'')+'><summary>'+detailIcon('document')+'<span>Descrizione</span></summary>'+
        '<p class="event-text">'+(linkedDescription(active.description) || 'Nessuna descrizione.')+'</p></details>';
    }
    if (key==='date' || key==='end') {
      if (key==='end' && !active.end) return '';
      const date=active[key] ? format(active[key],{weekday:'long',day:'numeric',month:'long',year:'numeric'}) : '';
      const value=date ? date.charAt(0).toUpperCase()+date.slice(1) : 'Data da definire';
      return '<div class="detail-datetime detail-date">'+detailIcon('calendar')+'<div>'+
        (active.end?'<small>'+(key==='date'?'Dal':'Al')+'</small>':'')+
        '<span class="'+(date?'':'detail-unassigned')+'">'+escape(value)+'</span></div></div>';
    }
    if (key==='time') {
      const time=eventTime(active);
      return '<div class="detail-datetime detail-time">'+detailIcon('clock')+'<span class="'+(time?'':'detail-unassigned')+'">'+escape(time || 'Orario da definire')+'</span></div>';
    }
    if (key==='place') {
      const raw=String(active.place??'').trim();
      if (!raw) return '<div class="detail-location detail-location-empty">'+detailIcon('location')+'<span class="detail-unassigned">Luogo da definire</span></div>';
      const church=isChurchPlace(raw);
      const url=church?churchMap:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(raw);
      return '<a class="detail-location" href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+detailIcon('location')+
        '<span class="detail-location-copy"><span class="detail-location-name">'+escape(church?'CG-Ruchheim':raw)+'</span>'+
        (church?'<small>'+escape(churchAddress)+'</small>':'')+'</span>'+detailIcon('external')+'</a>';
    }
    const value=String(active[key]??'').trim();
    const responsible=key==='responsible';
    return '<div class="detail-person"><span class="detail-person-label">'+serviceRoleIcon(key)+
      (responsible?'Conduzione':'Relatore')+'</span><span class="detail-person-name'+(value?'':' detail-unassigned')+'">'+
      escape(value||'Da definire')+'</span></div>';
  }
  function renderField([key,label,kind]) {
    if (readOnly) return previewField(key,label);
    const value = escape(active[key]);
    if (['date','time','end','endTime'].includes(key)) {
      const isEnd = key==='end' || key==='endTime';
      const isDate = key==='date' || key==='end';
      const id = 'editor-'+key;
      const title = {date:'Data inizio',time:'Ora inizio',end:'Data fine',endTime:'Ora fine'}[key];
      const limits = isDate ? ' min="'+(key==='end' && active.date ? escape(active.date) : '0001-01-01')+'" max="9999-12-31"' : '';
      const input = '<input id="'+id+'" type="'+(isDate?'date':'time')+'" name="'+key+'"'+limits+' value="'+value+'">';
      return '<div class="event-editor-datetime'+(isEnd?' event-editor-optional':'')+'">'+
        (isEnd ? '<button type="button" class="plain event-editor-add-end" aria-controls="'+id+'"'+(value?' hidden':'')+'>＋ '+title+'</button>' : '')+
        '<div class="event-editor-datetime-control"'+(isEnd&&!value?' hidden':'')+'>'+
        '<div class="event-editor-datetime-label"><label for="'+id+'">'+detailIcon(isDate?'calendar':'clock')+title+'</label>'+
        (isEnd ? '<button type="button" class="plain event-editor-clear-end" aria-label="Rimuovi '+title.toLowerCase()+'">×</button>' : '')+
        '</div>'+input+'</div></div>';
    }
    if (key==='place') {
      const value=String(place??'');
      return '<details id="event-place-optional" class="event-place-optional"><summary>'+detailIcon('location')+
        '<span>Luogo</span><span id="event-place-summary" class="event-place-summary">'+escape(isChurchPlace(value)?'CG-Ruchheim':value)+'</span></summary>'+
        '<div class="event-place-row"><input type="text" name="place" id="event-place-input" aria-label="Luogo" value="'+escape(value)+'" maxlength="5000">'+
        '<a id="event-place-map" class="icon-button" href="'+escape(isChurchPlace(value)?churchMap:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(value))+'" target="_blank" rel="noopener noreferrer" aria-label="Apri luogo nelle mappe" title="Apri nelle mappe">'+detailIcon('external')+'</a></div></details>';
    }
    if (key==='description') {
      const expanded = active.description?.trim() && (!mobileNavigation.matches || active.description.length <= 200 && active.description.split('\n').length <= 4);
      return '<details class="event-description"'+(expanded?' open':'')+'><summary>'+detailIcon('document')+'<span>Descrizione</span></summary>'+
        '<textarea name="description" aria-label="Descrizione" rows="3" maxlength="5000">'+value+'</textarea><div id="description-links" class="description-links" hidden></div></details>';
    }
    if (kind==='suggestions') {
      const names = catalogNames(key==='type' ? 'type' : 'speaker');
      return '<div class="event-choice"><label for="event-'+key+'">'+
        (key==='responsible'||key==='speaker'?detailIcon(key==='responsible'?'user':'microphone'):'')+label+'</label>'+
        '<div class="choice-control"><input id="event-'+key+'" type="text" name="'+key+
        '" maxlength="5000" value="'+value+'"'+(key==='type'?' required':'')+
        (key==='type'?' placeholder="Scegli o scrivi"':'')+'>'+
        '<button type="button" class="icon-button choice-toggle" aria-label="Mostra elenco: '+label+
        '" aria-expanded="false" aria-controls="'+key+'-choices"'+(names.length?'':' disabled')+'></button></div>'+
        '<div class="choice-options" id="'+key+'-choices" hidden>'+
        names.map(name=>'<button type="button" data-value="'+escape(name)+'">'+
            (key==='type' ? '<span class="color-swatch vivid-swatch" data-color="'+typeColor(name)+'" aria-hidden="true"></span>' : '')+
            escape(name)+'</button>').join('')+'</div></div>';
    }
    const field = kind==='select' ? '<select name="'+key+'" class="status-select" data-status="'+value+'">'+statuses.map(v=>option(v,statusLabel(v),v===active[key])).join('')+'</select>'
      : kind==='textarea' ? '<textarea rows="3" maxlength="5000" name="'+key+'">'+value+'</textarea>'
      : '<input name="'+key+'" type="'+kind+'" value="'+value+'" '+(key==='title'?'required ':'')+(kind==='date'?'min="0001-01-01" max="9999-12-31"':'maxlength="5000"')+'>';
    return '<label class="'+(kind==='textarea'?'wide':'')+'">'+label+field+'</label>';
  }
  const field = key => renderField(fields.find(([name])=>name===key));
  $('editor-edit-controls').hidden=readOnly;
  typeSlot.hidden = readOnly;
  typeSlot.innerHTML = readOnly ? '' : field('type');
  const statusSlot=$('editor-status');
  statusSlot.innerHTML=readOnly?'':field('status');
  const colorSlot=$('editor-occurrence-color');
  colorSlot.hidden=readOnly || !active.seriesId;
  colorSlot.innerHTML=colorSlot.hidden?'':'<span class="occurrence-color-label">Colore</span><select name="color" aria-label="Colore dell’occorrenza">'+
    option('','Colore del tipo',!active.color)+colorOptions(active.color)+'</select>';
  const badges=$('event-preview-badges');
  badges.hidden=!readOnly;
  badges.innerHTML=readOnly ? '<span class="row-type detail-type" data-color="'+escape(eventColor(active))+'">'+escape(active.type)+'</span>'+
    (active.status?'<span class="status-badge detail-status" data-status="'+escape(active.status)+'">'+detailIcon(detailStatusIcons[active.status]||'verify')+escape(statusLabel(active.status))+'</span>':'') : '';
  const programme = readOnly
    ? '<div class="detail-schedule"><div class="detail-date-stack">'+field('date')+field('end')+'</div>'+field('time')+'</div>'+field('place')
    : '<div class="event-schedule wide">'+['date','time','end','endTime'].map(field).join('')+'</div>'+
      '<div class="event-options wide">'+field('place')+'</div>';
  $('details').innerHTML = '<div class="editor-overview">'+
    '<section class="editor-card editor-program-card" aria-label="Date e preparazione"><div class="fields">'+programme+
    '</div></section><section class="editor-card editor-people-card" aria-label="Responsabili e relatore"><div class="editor-people">'+
    ['responsible','speaker'].map(field).join('')+'</div></section></div>'+
    '<div class="editor-notes">'+field('description')+
    '<details class="event-materials wide"><summary>'+detailIcon('attachment')+'<span>Allegati</span>'+' <span class="attachment-count">…</span></summary>'+attachments+'</details></div>'+
    '<section class="editor-card tasks"><div class="checklist-heading"><h3>'+detailIcon('checklist')+'Checklist</h3>'+
    '<div class="detail-checklist-metrics"><span id="checklist-summary"></span><progress id="detail-checklist-progress" aria-label="Avanzamento checklist" max="100" value="0"></progress></div>'+'</div><div id="task-list"></div>'+
    (readOnly ? '' : '<button type="button" class="plain" id="add-task">＋ Aggiungi attività</button>')+'</section>';
  if (readOnly) {
    $('task-list').innerHTML = active.tasks.map((task,index)=>'<label class="sheet-task">'+
      '<input type="checkbox" data-sheet-task="'+index+'" aria-label="'+escape(task.label)+'" '+(task.done?'checked ':'')+(!mayEdit()?'disabled':'')+'>'+
      '<span>'+escape(task.label)+'</span></label>').join('');
    $('task-list').onchange=event=>{
      const input=event.target.closest('[data-sheet-task]');
      if(!input || !mayEdit()) return;
      const index=Number(input.dataset.sheetTask);
      input.checked=active.tasks[index].done;
      preparationPending={item:active,index,input};
      $('prep-confirm-description').textContent=active.tasks[index].done?'Vuoi riaprire questa attività?':'Sei sicuro di voler segnare questa attività come completata?';
      preparationConfirm.textContent=active.tasks[index].done?'Riapri attività':'Conferma completamento';
      $('prep-confirm-task').textContent=active.tasks[index].label;
      $('prep-confirm-event').textContent=active.title;
      $('prep-confirm-date').textContent=dateLabel(active);
      $('prep-confirm-message').textContent='';
      preparationDialog.showModal();
      preparationCancel.focus();
    };
    const total = active.tasks.length;
    const done = active.tasks.filter(task=>task.done).length;
    const percent=total ? Math.round(done/total*100) : 0;
    $('checklist-summary').textContent = total ? done+' di '+total+' completate · '+percent+'%' : 'Nessuna attività';
    const progress=$('detail-checklist-progress');
    progress.value=percent;
    progress.hidden=!total;
  } else {
    $('event-form').elements.description.addEventListener('input',updateDescriptionLinks);
    updateDescriptionLinks();
    mountColorChoices($('event-form'));
    const placeInput = $('event-place-input');
    placeInput.addEventListener('input',()=>{
      const value=placeInput.value.trim();
      $('event-place-summary').textContent=isChurchPlace(value)?'CG-Ruchheim':value;
      $('event-place-map').href=isChurchPlace(value)?churchMap:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(value);
    });
    const {date,end,status,time,endTime} = $('event-form').elements;
    const syncEndTime=()=>{endTime.min=(!end.value || end.value===date.value)?time.value:'';};
    time.addEventListener('input',syncEndTime);
    end.addEventListener('change',syncEndTime);
    syncEndTime();
    status.addEventListener('change',()=>{ status.dataset.status = status.value; });
    date.onchange = () => { end.min = date.value || '0001-01-01'; syncEndTime(); };
    for (const input of [end,endTime]) {
      const field = input.closest('.event-editor-optional');
      const control = input.parentElement;
      const add = field.querySelector('.event-editor-add-end');
      const clear = field.querySelector('.event-editor-clear-end');
      const reveal = () => { control.hidden = false; add.hidden = true; };
      add.onclick = () => { reveal(); input.focus(); };
      clear.onclick = () => {
        input.value = '';
        control.hidden = true;
        add.hidden = false;
        syncEndTime();
        add.focus();
      };
      input.addEventListener('invalid',reveal);
    }
    $('event-form').querySelectorAll('.event-choice').forEach(choice=>{
      const input = choice.querySelector('input');
      const toggle = choice.querySelector('.choice-toggle');
      const list = choice.querySelector('.choice-options');
      if (input.name==='type') {
        const paint = () => {
          choice.dataset.color = $('event-form').elements.color?.value || typeColor(input.value);
        };
        $('event-form').elements.color?.addEventListener('change',paint);
        input.addEventListener('input',paint);
        paint();
      }
      function setOpen(open) {
        list.hidden = !open;
        toggle.setAttribute('aria-expanded',String(open));
      }
      toggle.onclick = () => {
        const open = list.hidden;
        setOpen(open);
        if (open) list.querySelector('button').focus();
      };
      list.onclick = event => {
        const item = event.target.closest('button[data-value]');
        if (!item) return;
        input.value = item.dataset.value;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        setOpen(false);
        input.focus();
      };
      choice.addEventListener('keydown',event=>{
        if (event.key==='Escape' && !list.hidden) {
          event.preventDefault();
          setOpen(false);
          toggle.focus();
        }
      });
    });
    $('event-form').onpointerdown = event => {
      $('event-form').querySelectorAll('.choice-toggle[aria-expanded="true"]').forEach(toggle=>{
        if (toggle.closest('.event-choice').contains(event.target)) return;
        toggle.setAttribute('aria-expanded','false');
        $(toggle.getAttribute('aria-controls')).hidden = true;
      });
    };
    for (const task of active.tasks) addTask(task);
    updateChecklistCount();
    $('task-list').onchange = updateChecklistCount;
    $('add-task').onclick = () => {
      if ($('task-list').children.length<80) addTask({label:'',done:false}).focus();
    };
  }
  setupAttachments(readOnly);
  if(!readOnly) editorBaseline=editorFingerprint();
}

function updateChecklistCount() {
  const list = $('task-list');
  const done = list.querySelectorAll('input:checked').length;
  const total = list.children.length;
  const percent=total ? Math.round(done/total*100) : 0;
  $('checklist-summary').textContent = total ? done+' di '+total+' completate · '+percent+'%' : 'Nessuna attività';
  const progress=$('detail-checklist-progress');
  progress.value=percent;
  progress.hidden=!total;
}

function addTask(task) {
  const item = document.createElement('div');
  item.className = 'task';
  item.innerHTML = '<input type="checkbox" aria-label="Attività completata" '+(task.done?'checked':'')+'><input type="text" maxlength="240" aria-label="Descrizione attività" value="'+escape(task.label)+'"><button type="button" class="icon-button delete-icon" aria-label="Rimuovi attività" title="Rimuovi attività"></button>';
  item.querySelector('button').onclick = () => {
    item.remove();
    updateChecklistCount();
    $('add-task').focus();
  };
  $('task-list').append(item);
  updateChecklistCount();
  return item.querySelector('input[type=text]');
}

$('delete-event').onclick = async () => {
  if (!canSave || isNewEvent || $('delete-event').hidden || $('save').disabled) return;
  if (!window.confirm('Eliminare «'+active.title+'» dal calendario?')) return;
  $('save').disabled = $('delete-event').disabled = true;
  $('form-message').textContent = 'Eliminazione in corso…';
  try {
    const {id,revision} = active;
    const response = await apiFetch('/api/events',{
      method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,revision})
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    events = events.filter(event=>event.id!==id);
    $('editor').close();
    onEditorChange?.(id);
    fillTypes();

    render();
    notice('Evento eliminato.');
  } catch (error) {
    $('form-message').textContent = error.message || 'Eliminazione non riuscita.';
  } finally {
    $('save').disabled = $('delete-event').disabled = false;
  }
};

const mailForm = $('mail-form');
const mailDialog = $('mail-dialog');
let mailRequest;
const mailDraft = ()=>JSON.stringify([...new FormData(mailForm)]);
let mailSending=false;
mailDialog.addEventListener('cancel',event=>{if(mailSending) event.preventDefault();});

function mailSummary(job) {
  return [job.subject,job.recipient,new Date((job.claimed ?? job.due)*1000).toLocaleString('it-IT'),
    mailStates[job.status]].join(' · ');
}

async function loadLatestMail() {
  const {configured,jobs,issue} = await jsonApi('/api/mail?view=latest');
  $('mail-submit').disabled = !configured;
  if (!configured) $('mail-message').textContent = issue || 'Configurazione email incompleta su Cloudflare.';
  $('mail-latest').textContent = jobs.length ? 'Ultimo invio · '+mailSummary(jobs[0]) : '';
}

let mailHistoryPage=1;
let mailHistoryRequest=0;
async function loadAdminMailHistory() {
  const request=++mailHistoryRequest;
  const result=await jsonApi('/api/mail?view=history&'+historyParams('mail-history',mailHistoryPage));
  if(request!==mailHistoryRequest) return;
  const {jobs}=result;
  $('mail-history-message').textContent=jobs.length?'':'Nessun invio con questi filtri.';
  $('mail-history').replaceChildren(...jobs.map(job=>{
    const row=document.createElement('li');
    row.textContent=mailSummary(job)+' · '+job.owner;
    if(job.canCancel){
      const cancel=document.createElement('button');
      cancel.type='button';cancel.className='plain';cancel.textContent='Annulla invio';
      cancel.onclick=async()=>{
        cancel.disabled=true;
        try{await jsonApi('/api/mail',{action:'cancel',id:job.id});await loadAdminMailHistory();}
        catch(error){$('mail-history-message').textContent=error.message;cancel.disabled=false;}
      };
      row.append(' ',cancel);
    }
    return row;
  }));
  historyPager('mail-history',result,page=>{mailHistoryPage=page;return loadAdminMailHistory();});
}

const activityTime = new Intl.DateTimeFormat('it-IT',{
  dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'
});
let activityPage=1;
let activityRequest=0;

function historyParams(prefix,page) {
  const data=new FormData($(prefix+'-filters'));
  const params=new URLSearchParams({page});
  for(const [key,value] of data){
    if(!value) continue;
    if(key==='from'||key==='to'){
      const date=new Date(value);
      if(Number.isNaN(date.getTime())) throw new Error('Data non valida.');
      params.set(key,Math.floor(date.getTime()/1000)+(key==='to'?59:0));
    }else params.set(key,value);
  }
  if(params.has('from')&&params.has('to')&&Number(params.get('from'))>Number(params.get('to'))) throw new Error('La data iniziale deve precedere quella finale.');
  return params;
}

function historyPager(prefix,{page,total,pageSize},change) {
  const target=$(prefix+'-pages');
  const pages=Math.max(1,Math.ceil(total/pageSize));
  target.replaceChildren();
  if(!total) return;
  for(const [label,next] of [['Indietro',page-1],['Avanti',page+1]]){
    const button=document.createElement('button');
    button.type='button';button.className='plain';button.innerHTML=next<page ? '<svg class="action-icon ui-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>'+label : label+'<svg class="action-icon ui-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 6 6 6-6 6"/></svg>';
    button.disabled=next<1||next>pages;
    button.onclick=async()=>{
      target.querySelectorAll('button').forEach(b=>b.disabled=true);
      try{await change(next);}
      catch(error){$(prefix+'-message').textContent=error.message;}
    };
    if(next>page){
      const text=document.createElement('span');
      text.textContent='Pagina '+page+' di '+pages+' · '+total+' risultati';
      target.append(text);
    }
    target.append(button);
  }
}

async function loadActivity() {
  const request=++activityRequest;
  const message=$('activity-message');
  message.textContent='Caricamento…';
  try {
    const result=await jsonApi('/api/activity?'+historyParams('activity',activityPage));
    if(request!==activityRequest) return;
    $('activity-list').innerHTML=result.entries.map(({action,target,actor,time})=>{
      const date=new Date(time*1000);
      return '<li><strong>'+escape(activityLabels[action]||action)+'</strong><span>'+escape(target)+
        '</span><small>'+escape(actor)+' · <time datetime="'+date.toISOString()+'">'+activityTime.format(date)+'</time></small></li>';
    }).join('');
    message.textContent=result.entries.length?'':'Nessuna attività con questi filtri.';
    historyPager('activity',result,page=>{activityPage=page;return loadActivity();});
  }catch(error){if(request===activityRequest) message.textContent=error.message;}
}

for(const prefix of ['activity','mail-history']){
  const form=$(prefix+'-filters');
  const values=prefix==='activity'?activityLabels:mailStates;
  form.elements.type.innerHTML=option('','Tutti')+Object.entries(values).map(([value,label])=>option(value,label)).join('');
  const reload=async()=>{
    if(prefix==='activity'){activityPage=1;await loadActivity();}
    else {mailHistoryPage=1;try{await loadAdminMailHistory();}catch(error){$('mail-history-message').textContent=error.message;}}
  };
  form.onsubmit=event=>{event.preventDefault();reload();};
  form.onreset=()=>queueMicrotask(reload);
}

const iconPaths={edit:'<path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',plus:'<path d="M12 5v14M5 12h14"/>',save:'<path d="m5 12 4 4L19 6"/>',cancel:'<path d="m6 6 12 12M6 18 18 6"/>'};
const actionIcon=kind=>'<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+iconPaths[kind]+'</svg>';
const weekdays = ['Domenica','Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato'];
const seriesForm = $('series-form');
const seriesDialog = $('series-dialog');
const seriesBody = seriesDialog.querySelector('.account-content');
const seriesViewport = window.visualViewport;

function fitSeriesToViewport() {
  if (!seriesViewport || !mobileNavigation.matches || !seriesDialog.matches(':modal') || seriesViewport.scale !== 1) {
    seriesDialog.style.removeProperty('--series-visible-height');
    seriesDialog.style.removeProperty('--series-visible-top');
    return;
  }
  seriesDialog.style.setProperty('--series-visible-height',seriesViewport.height+'px');
  seriesDialog.style.setProperty('--series-visible-top',seriesViewport.offsetTop+'px');
  const field = document.activeElement;
  if (!seriesForm.contains(field) || !field.matches('input,textarea,select')) return;
  const bounds = seriesBody.getBoundingClientRect();
  const rect = field.getBoundingClientRect();
  if (rect.bottom > bounds.bottom-10) seriesBody.scrollTop += rect.bottom-bounds.bottom+10;
  else if (rect.top < bounds.top+8) seriesBody.scrollTop -= bounds.top+8-rect.top;
}

seriesViewport?.addEventListener('resize',fitSeriesToViewport);
seriesViewport?.addEventListener('scroll',fitSeriesToViewport);
seriesDialog.addEventListener('close',fitSeriesToViewport);
seriesDialog.addEventListener('cancel',event=>{ if (seriesBusy) event.preventDefault(); });
seriesForm.addEventListener('focusin',()=>requestAnimationFrame(fitSeriesToViewport));
const seriesMessage = $('series-message');
$('new-series').innerHTML=actionIcon('plus')+'<span>Nuova serie</span>';
$('cancel-series').innerHTML=actionIcon('cancel')+'<span>Annulla</span>';
seriesForm.querySelector('[type=submit]').innerHTML=actionIcon('save')+'<span>Salva serie</span>';
const syncSeriesEndTime=()=>{seriesForm.elements.endTime.min=seriesForm.elements.time.value;};
seriesForm.elements.time.addEventListener('input',syncSeriesEndTime);
let currentSeries;
let seriesBusy = false;

function editSeries(series) {
  currentSeries = series;
  seriesForm.reset();
  $('series-form-title').textContent = series ? 'Modifica serie' : 'Nuova serie settimanale';
  $('series-weekday').innerHTML = weekdays.map((day,i)=>option(String(i),day)).join('');
  const oldColor = seriesForm.elements.color;
  const seriesColorSelect = document.createElement('select');
  seriesColorSelect.id = 'series-color';
  seriesColorSelect.name = 'color';
  seriesColorSelect.innerHTML = option('','Colore del tipo')+colorOptions(series?.color);
  seriesForm.querySelector('.visual-color-picker')?.remove();
  oldColor.replaceWith(seriesColorSelect);
  $('series-types').innerHTML = catalogNames('type').map(name=>option(name)).join('');
  if (series) {
    for (const field of seriesForm.elements) {
      if (field.name && Object.hasOwn(series,field.name)) field.value = series[field.name];
    }
  } else {
    seriesForm.elements.starts.value = today;
    seriesForm.elements.weekday.value = String(new Date(today+'T12:00:00Z').getUTCDay());
  }
  syncSeriesEndTime();
  mountColorChoices(seriesForm);
  markDialogFormClean(seriesForm);
  seriesForm.hidden = false;
  if (mobileNavigation.matches) $('series-form-title').scrollIntoView({block:'nearest'});
  else seriesForm.elements.title.focus();
}

async function refreshSeries() {
  const series = await jsonApi('/api/series');
  const list = $('series-list');
  list.replaceChildren();
  for (const rule of series) {
    const row = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = rule.title;
    const meta = document.createElement('small');
    meta.textContent = weekdays[rule.weekday]+(rule.time ? ' · '+eventTime(rule) : '')+' · '+format(rule.starts,{dateStyle:'short'})+' – '+format(rule.until,{dateStyle:'short'});
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'plain';
    edit.innerHTML = actionIcon('edit')+'<span>Modifica</span>';
    edit.onclick = () => { if (!seriesBusy) editSeries(rule); };
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger-outline';
    remove.innerHTML = actionIcon('trash')+'<span>Elimina</span>';
    remove.onclick = () => {
      if (seriesBusy || !confirm('Eliminare la serie «'+rule.title+'» e tutte le sue occorrenze, comprese le modifiche e gli allegati?')) return;
      saveSeries({id:rule.id,revision:rule.revision,action:'delete'},'Serie eliminata.');
    };
    const actions = document.createElement('div');
    actions.className = 'series-actions';
    actions.append(edit,remove);
    row.append(title,meta,actions);
    list.append(row);
  }
  if (!series.length) {
    const empty = document.createElement('li');
    empty.className = 'muted';
    empty.textContent = 'Nessuna serie ricorrente.';
    list.append(empty);
  }
}

async function saveSeries(data,message) {
  if (seriesBusy) return;
  seriesBusy = true;
  seriesForm.querySelector('[type="submit"]').disabled = true;
  seriesMessage.textContent = '';
  try {
    await jsonApi('/api/series',data);
    seriesForm.hidden = true;
    await Promise.all([refreshSeries(),jsonApi('/api/events').then(items=>{
      events = items;
      fillTypes();
      render();
    })]);
    seriesMessage.textContent = message;
  } catch (error) { seriesMessage.textContent = error.message; }
  finally {
    seriesBusy = false;
    seriesForm.querySelector('[type="submit"]').disabled = false;
  }
}

$('open-series').onclick = async () => {
  if (!isAdmin()) return;
  $('admin-menu').open = false;
  seriesForm.hidden = true;
  $('series-list').replaceChildren();
  seriesMessage.textContent = 'Caricamento…';
  openAdminPanel(seriesDialog);
  fitSeriesToViewport();
  try { await refreshSeries(); seriesMessage.textContent = ''; }
  catch(error) { seriesMessage.textContent = error.message; }
};
$('new-series').onclick = () => { if (!seriesBusy) editSeries(); };
$('cancel-series').onclick = () => { if (!seriesBusy) seriesForm.hidden = true; };
seriesForm.onsubmit = event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(seriesForm));
  saveSeries({...data,weekday:Number(data.weekday),id:currentSeries?.id,
    revision:currentSeries?.revision ?? 0,status:currentSeries?.status || 'Da preparare'},'Serie salvata.');
};

$('open-activity').onclick = async () => {
  if (!isAdmin()) return;
  $('admin-menu').open = false;
  activityPage = 1;
  $('activity-list').replaceChildren();
  $('activity-pages').replaceChildren();
  openAdminPanel($('activity-dialog'));
  await loadActivity();
};

$('open-mail-history').onclick = async () => {
  if (!isAdmin()) return;
  $('system-dialog').close();
  $('admin-menu').open = false;
  mailHistoryPage = 1;
  $('mail-history-pages').replaceChildren();
  $('mail-history').replaceChildren();
  $('mail-history-message').textContent = 'Caricamento…';
  openAdminPanel($('mail-history-dialog'));
  try { await loadAdminMailHistory(); }
  catch (error) { $('mail-history-message').textContent = error.message; }
};

mailForm.elements.mode.onchange = () => {
  const scheduled = mailForm.elements.mode.value==='later';
  $('mail-date').hidden = !scheduled;
  mailForm.elements.when.required = scheduled;
  $('mail-submit').textContent = scheduled ? 'Programma promemoria' : 'Invia email';
};

const sharing = $('event-sharing');
sharing.addEventListener('click',event=>{
  if (event.target.closest('button')) sharing.open = false;
});
$('editor').addEventListener('click',event=>{
  if (!sharing.contains(event.target)) sharing.open = false;
});
sharing.addEventListener('keydown',event=>{
  if (event.key !== 'Escape' || !sharing.open) return;
  event.preventDefault();
  event.stopPropagation();
  sharing.open = false;
  sharing.querySelector('summary').focus();
});

$('share-event').onclick = () => {
  if (!isNewEvent) sharePdf(active.title,'evento-ruchheim.pdf',[active],{single:true});
};
$('copy-event-link').onclick = () => {
  if (isNewEvent) return;
  const link = new URL(location.pathname,location.origin);
  link.searchParams.set('event',active.id);
  link.hash = 'team';
  copyAgendaLink(link.href);
};
$('event-mail').onclick = async () => {
  if (!canSave || isNewEvent || $('save').disabled) return;
  mailForm.reset();
  mailRequest = undefined;
  mailForm.elements.mode.onchange();
  mailForm.elements.subject.value = active.title.replace(/[\r\n]/g,' ').slice(0,200);
  mailForm.elements.body.value = [active.title,dateLabel(active),active.time && 'Orario: '+active.time,
    'Luogo: '+(active.place || churchPlace),active.speaker && 'Relatore: '+active.speaker].filter(Boolean).join('\n').slice(0,6000);
  $('mail-zone').textContent = 'Data e ora ('+Intl.DateTimeFormat().resolvedOptions().timeZone+')';
  $('mail-latest').textContent = '';
  $('mail-message').textContent = '';
  $('mail-submit').disabled = true;
  markDialogFormClean(mailForm,mailDraft);
  mailDialog.showModal();
  try { await loadLatestMail(); }
  catch (error) { $('mail-message').textContent=error.message; }
};

mailForm.onsubmit = async event => {
  event.preventDefault();
  if ($('mail-submit').disabled) return;
  const {to,subject,body,mode,when} = mailForm.elements;
  const data = {action:'send',to:to.value,subject:subject.value,body:body.value};
  if (mode.value==='later') {
    data.due = Math.floor(new Date(when.value).getTime()/1000);
    if (!Number.isFinite(data.due) || data.due<=Date.now()/1000) {
      $('mail-message').textContent = 'Scegli una data e un orario futuri.';
      return;
    }
  }
  const key = JSON.stringify(data);
  if (mailRequest?.key!==key) mailRequest = {key,id:crypto.randomUUID()};
  const submittedDraft=mailDraft();
  $('mail-submit').disabled = true;
  mailSending = true;
  try {
    const result = await jsonApi('/api/mail',{...data,id:mailRequest.id});
    $('mail-message').textContent = result.status==='sent' ? 'Email inviata.'
      : result.status==='pending' && data.due ? 'Promemoria programmato.'
      : result.status==='failed' ? 'Invio rifiutato da Google.'
      : 'Esito non ancora confermato. Controlla lo storico prima di riprovare.';
    if (result.status==='failed') mailRequest = undefined;
    else markDialogFormClean(mailForm,mailDraft,submittedDraft);
  } catch (error) { $('mail-message').textContent=error.message; }
  try { await loadLatestMail(); }
  catch { $('mail-submit').disabled=false; }
  finally { mailSending=false; }
};

async function save(event) {
  event.preventDefault();
  if (!canSave || $('save').hidden || $('save').disabled) return;
  const data = Object.fromEntries(new FormData(event.target));
  data.place = data.place.trim() || churchPlace;
  if (active.seriesId && !active.place && data.place===churchPlace) data.place = '';
  data.color = data.color ?? active.color ?? '';
  data.materials = active.materials || '';
  data.tasks = [...$('task-list').children].map(item=>({
    label:item.querySelector('input[type=text]').value.trim(),
    done:item.querySelector('input[type=checkbox]').checked
  })).filter(task=>task.label);
  data.id = active.id;
  data.revision = active.revision;
  $('save').disabled = true;
  $('form-message').textContent = 'Salvataggio in corso…';
  try {
    const response = await apiFetch('/api/events',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const saved = await response.json();
    if (!response.ok) throw new Error(saved.error);
    events = [...events.filter(item=>item.id!==saved.id),saved];

    if (saved.date && view==='agenda') month = saved.date.slice(0,7);
    $('editor').close();
    onEditorChange?.(saved.id,saved);
    fillTypes();

    render();
    notice('Scheda salvata.');
  } catch (error) {
    $('form-message').textContent = error.message || 'Salvataggio non riuscito.';
  } finally { $('save').disabled = false; }
}

export function selectView() {
  listPage = 1;
  view = ['agenda','prep','team'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'agenda';
  const params = new URLSearchParams(location.search);
  const period = $('period-filter');
  const requested = params.get('period-filter');
  period.value = [...period.options].some(option=>option.value===requested)
    ? requested : (view==='agenda'?'':'future');
  for (const id of ['type-filter','from','to','recurring-filter']) $(id).value = params.get(id) || '';
  render();
}

function moveMonth(by) {
  const next = new Date(month+'-01T12:00:00Z');
  next.setUTCMonth(next.getUTCMonth()+by);
  const year = next.getUTCFullYear();
  if (year >= 1 && year <= 9999) navigateMonth(next.toISOString().slice(0,7));
}

function navigateMonth(next) {

  month = next;
  render();
}

$('calendar-month').innerHTML = Array.from({length:12},(_,index)=>{
  const value = String(index+1).padStart(2,'0');
  const label=format('2026-'+value+'-01',{month:'long'});
  return option(value,label.charAt(0).toUpperCase()+label.slice(1));
}).join('');
$('calendar-month').onchange = () => navigateMonth(month.slice(0,4)+'-'+$('calendar-month').value);
function syncCalendarMonthPicker() {
  const select=$('calendar-month'),selected=select.selectedOptions[0];
  $('calendar-month-label').textContent=selected?.textContent||'';
  $('calendar-month-trigger').setAttribute('aria-label','Mese: '+(selected?.textContent||'')+'. Scegli mese');
  for(const button of $('calendar-month-options').children)button.setAttribute('aria-pressed',String(button.dataset.value===select.value));
}
function initCalendarMonthPicker() {
  const select=$('calendar-month'),picker=$('calendar-month-picker'),trigger=$('calendar-month-trigger'),menu=$('calendar-month-options');
  for(const option of select.options){
    const button=document.createElement('button');
    button.type='button';button.className='calendar-month-option';button.dataset.value=option.value;button.textContent=option.textContent;
    button.onclick=()=>{
      select.value=option.value;
      picker.open=false;
      navigateMonth(month.slice(0,4)+'-'+option.value);
      trigger.focus({preventScroll:true});
    };
    menu.append(button);
  }
  picker.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&picker.open){event.preventDefault();picker.open=false;trigger.focus();return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();
    picker.open=true;
    const buttons=[...menu.children],index=buttons.indexOf(document.activeElement);
    const chosen=buttons.findIndex(button=>button.dataset.value===select.value);
    const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:index<0?chosen:event.key==='ArrowDown'?(index+1)%buttons.length:(index-1+buttons.length)%buttons.length;
    buttons[Math.max(0,next)]?.focus();
  });
  document.addEventListener('pointerdown',event=>{if(picker.open&&!picker.contains(event.target))picker.open=false;});
  document.addEventListener('focusin',event=>{if(picker.open&&!picker.contains(event.target))picker.open=false;});
  select.value=month.slice(5);
  syncCalendarMonthPicker();
}
initCalendarMonthPicker();

function applyCalendarYear() {
  const input=$('calendar-year'),year=String(Number(input.value)).padStart(4,'0');
  if(isYear(year)&&input.validity.valid) {
    if(year!==month.slice(0,4))navigateMonth(year+'-'+$('calendar-month').value);
  } else input.value=Number(month.slice(0,4));
}
$('year-form').onsubmit=event=>{event.preventDefault();applyCalendarYear();};
$('calendar-year').onchange=applyCalendarYear;
fillTypes();
function jumpToFirstEventOfType() {
  if(view!=='agenda' || !$('type-filter').value)return;
  const candidates=sorted(events.filter(event=>event.date && matches(event)));
  const period=$('period-filter').value;
  const upcoming=(!period || period==='future')
    ? candidates.find(event=>(event.end||event.date)>=today && !closed(event))
    : undefined;
  const first=upcoming ?? candidates[0];
  if(!first)return;

  let from=upcoming || period==='future'?today:'';
  if(period==='custom')from=$('from').value;
  else if(period==='current-month')from=nowMonth+'-01';
  else if(period==='next-month')from=nextMonth+'-01';
  else if(isYear(period))from=period+'-01-01';
  month=(first.date<from?from:first.date).slice(0,7);
}

for (const id of ['type-filter','period-filter','from','to','recurring-filter']) $(id).onchange = () => {
  listPage = 1;
  if(id==='type-filter')jumpToFirstEventOfType();
  render();
};
$('reset').onclick = () => {
  listPage = 1;
  for (const id of ['type-filter','period-filter','from','to','recurring-filter']) $(id).value='';
  render();
};
$('recurring-toggle').onclick = () => {
  $('recurring-filter').value = $('recurring-filter').value==='without' ? '' : 'without';
  listPage = 1;
  render();
};
document.querySelectorAll('[data-period-preset]').forEach(button=>{button.onclick=()=>{
  $('period-filter').value=button.dataset.periodPreset;
  listPage=1;
  render();
};});
$('today').onclick = () => navigateMonth(nowMonth);
$('prev').onclick = () => moveMonth(-1);
$('next').onclick = () => moveMonth(1);

// Horizontal calendar gestures preserve vertical scrolling and ordinary event taps.
function bindCalendarSwipe(calendar) {
  let gesture = null;
  let suppressClickUntil = 0;
  calendar.addEventListener('touchstart', event => {
    gesture = mobileNavigation.matches && event.touches.length === 1
      ? {x:event.touches[0].clientX,y:event.touches[0].clientY,axis:null}
      : null;
  }, {passive:true});
  calendar.addEventListener('touchmove', event => {
    if (!gesture) return;
    if (event.touches.length !== 1) { gesture = null; return; }
    const dx = event.touches[0].clientX - gesture.x;
    const dy = event.touches[0].clientY - gesture.y;
    if (!gesture.axis && Math.max(Math.abs(dx),Math.abs(dy)) > 12)
      gesture.axis = Math.abs(dx) > Math.abs(dy)*1.4 ? 'x' : 'y';
    if (gesture.axis === 'x') {
      suppressClickUntil = performance.now()+800;
      if (event.cancelable) event.preventDefault();
    }
  }, {passive:false});
  calendar.addEventListener('touchend', event => {
    const current = gesture;
    gesture = null;
    if (!current || current.axis === 'y' || event.touches.length || !event.changedTouches.length) return;
    const dx = event.changedTouches[0].clientX-current.x;
    const dy = event.changedTouches[0].clientY-current.y;
    const threshold = Math.max(48,Math.min(80,calendar.clientWidth*.16));
    if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy)*1.6) return;
    suppressClickUntil = performance.now()+800;
    if (event.cancelable) event.preventDefault();
    moveMonth(dx < 0 ? 1 : -1);
  }, {passive:false});
  calendar.addEventListener('touchcancel', () => { gesture = null; }, {passive:true});
  calendar.addEventListener('click', event => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}
bindCalendarSwipe($('days'));

$('more').onclick = () => { showAll=!showAll; render(); };
$('new-event').disabled = true;
$('new-event').onclick = () => openEditor();

function updateEventNavigation(){
  const nav=$('event-navigation');
  nav.hidden=!editorReadOnly || isNewEvent || editorSequence.length<2;
  const index=editorSequence.findIndex(e=>e.id===active?.id);
  $('event-previous').disabled=index<=0;
  $('event-next').disabled=index<0 || index>=editorSequence.length-1;
}
function positionEventNavigation(){
  if(mobileNavigation.matches || !$('editor').open || $('event-navigation').hidden) return;
  const rect=$('editor').getBoundingClientRect();
  const nav=$('event-navigation');
  nav.style.setProperty('--event-nav-y',Math.round(rect.top+rect.height/2)+'px');
  nav.style.setProperty('--event-nav-left',Math.max(8,rect.left-70)+'px');
  nav.style.setProperty('--event-nav-right',Math.min(window.innerWidth-64,rect.right+14)+'px');
}

function navigateEvent(direction){
  if(!editorReadOnly || isNewEvent || !$('editor').open) return;
  const index=editorSequence.findIndex(e=>e.id===active?.id);
  const next=editorSequence[index+direction];
  if(index<0 || !next) return;
  active=onEditorChange ? next : (events.find(e=>e.id===next.id)||next);
  active={...active,endTime:active.endTime ?? active.churchtools?.endTime ?? ''};
  renderEditor(false);
  $('details').scrollTop=0;
  if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches && $('details').animate) $('details').animate([{opacity:.35,transform:'translateX('+direction*12+'px)'},{opacity:1,transform:'translateX(0)'}],{duration:180,easing:'ease-out'});
  positionEventNavigation();
}
$('event-previous').onclick=()=>navigateEvent(-1);
$('event-next').onclick=()=>navigateEvent(1);
window.addEventListener('resize',positionEventNavigation);
window.visualViewport?.addEventListener('resize',positionEventNavigation);
if(window.ResizeObserver) new ResizeObserver(positionEventNavigation).observe($('editor'));
$('editor').addEventListener('scroll',positionEventNavigation,{passive:true});
const eventInteractive=target=>target.closest('input,textarea,select,button,a,summary,[contenteditable]');
$('editor').addEventListener('keydown',event=>{
 if(!editorReadOnly || eventInteractive(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
 if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();navigateEvent(event.key==='ArrowLeft'?-1:1);}
});
let eventTouch;
$('details').addEventListener('touchstart',event=>{
 eventTouch=null;
 if(!editorReadOnly || event.touches.length!==1 || eventInteractive(event.target) || window.getSelection()?.toString()) return;
 const touch=event.touches[0];eventTouch={x:touch.clientX,y:touch.clientY,at:Date.now()};
},{passive:true});
$('details').addEventListener('touchcancel',()=>{eventTouch=null;},{passive:true});
$('details').addEventListener('touchend',event=>{
 const start=eventTouch;eventTouch=null;
 if(!start || !editorReadOnly || event.changedTouches.length!==1 || window.getSelection()?.toString()) return;
 const touch=event.changedTouches[0],dx=touch.clientX-start.x,dy=touch.clientY-start.y;
 if(Math.abs(dx)>=70 && Math.abs(dx)>Math.abs(dy)*1.6 && Date.now()-start.at<800) navigateEvent(dx<0?1:-1);
},{passive:true});

$('close-editor').onclick = $('cancel').onclick = requestEditorClose;
$('editor').addEventListener('cancel',event=>{event.preventDefault();requestEditorClose();});
$('unsaved-continue').onclick=()=>$('unsaved-dialog').close();
$('unsaved-discard').onclick=()=>{$('unsaved-dialog').close();$('editor').close();};
$('unsaved-save').onclick=()=>{$('unsaved-dialog').close();$('event-form').requestSubmit();};
$('edit-event').onclick = () => {
  if (!canSave) return;
  const materials = $('event-attachments').closest('details');
  const keepMaterialsOpen = materials.open;
  renderEditor(true);
  if (keepMaterialsOpen) {
    const editableMaterials = $('event-attachments').closest('details');
    editableMaterials.open = true;
    editableMaterials.querySelector('summary').focus({preventScroll:true});
    editableMaterials.scrollIntoView({block:'nearest'});
  } else {
    $('event-form').elements.title.focus();
  }
};
$('event-form').onsubmit = save;
document.addEventListener('click',event=>{
  const catalogMenu = $('catalog-menu');
  if (catalogMenu.open && !catalogMenu.contains(event.target)) catalogMenu.open = false;
  const teamSharing = $('team').querySelector('.team-sharing[open]');
  if (teamSharing && !teamSharing.contains(event.target)) teamSharing.open = false;
  const pageButton = event.target.closest('button[data-list-page]');
  if (pageButton) {
    listPage = Number(pageButton.dataset.listPage);
    render();
    const heading = $(view).querySelector('h2, .panel-head .muted');
    heading.tabIndex = -1;
    heading.focus();
    heading.scrollIntoView({block:'start'});
    return;
  }
  const control = event.target.closest('button[data-view],button[data-event],button[data-new-date]');
  if (!control) return;
  if (control.dataset.view) {
    const target = new URL('./',location.href);
    target.hash = control.dataset.view;
    window.dispatchEvent(new CustomEvent('agenda:navigate',{detail:target.href}));
    return;
  }
  if (control.dataset.newDate && canSave) openEditor(undefined,true,control.dataset.newDate);
  if (control.dataset.event) {
    const item = events.find(e=>e.id===control.dataset.event);
    if (item) openEditor(item);
  }
});
selectView();

export async function refreshAgenda() {
  try {
    const response = await apiFetch('/api/events');
    if (!response.ok) throw new Error('Calendario non disponibile');
    events = await response.json();
    eventsLoaded = true;
    $('catalog-menu').hidden = false;
    fillTypes(new URLSearchParams(location.search).get('type-filter') || $('type-filter').value);

    render();
    try {
      catalog = await jsonApi('/api/catalog');
      if ($('catalog-dialog').open) renderCatalog();
      fillTypes(new URLSearchParams(location.search).get('type-filter') || $('type-filter').value);
      render();
    } catch (error) {
      if (error.status!==404) notice('Impossibile caricare gli elenchi di relatori e tipi di evento.','error');
    }
    canSave = mayEdit();
    $('new-event').disabled = !canSave;
    if (view==='agenda') render();
    const eventId = new URLSearchParams(location.search).get('event');
    if (view==='team' && eventId) {
      const shared = events.find(event=>event.id===eventId);
      if (shared) openEditor(shared,false);
      else notice('Evento non disponibile.','error');
    }
  } catch {
    notice('Impossibile caricare il calendario. Riprova tra poco.','error');
  }
}
refreshAgenda();

initSystemStatus();

let backupBusy=false;
$('open-backup').onclick=async()=>{
  if(!isAdmin()) return;
  $('admin-menu').open=false;
  openAdminPanel($('backup-dialog'));
  loadDatabasePanel();
  if(backupBusy) return;
  $('backup-download').disabled=true;
  $('backup-message').textContent='Verifica configurazione…';
  try {
    const data=await jsonApi('/api/backups');
    $('backup-download').disabled=!data.configured;
    $('backup-setup').open=!data.configured;
    $('backup-state').textContent=data.configured?'Pronto per esportare':'Configurazione richiesta';
    $('backup-state').dataset.state=data.configured?'ready':'setup';
    $('backup-message').textContent=data.configured?'':'Per attivare il download configura le due impostazioni indicate sotto.';
  } catch(error) {
    $('backup-state').textContent='Non disponibile';
    $('backup-message').textContent=error.message;
    $('backup-setup').open=true;
  }
};
$('backup-download').onclick=async()=>{
  if(!isAdmin() || backupBusy) return;
  backupBusy=true;
  $('backup-download').disabled=true;
  $('backup-download-label').textContent='Preparazione in corso…';
  $('backup-message').textContent='Cloudflare sta creando il backup completo. Mantieni aperta questa pagina.';
  try {
    const response=await apiFetch('/api/backups',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    if(!response.ok) {
      const error=await response.json();
      throw new Error(error.error || 'Backup non riuscito.');
    }
    if(!response.headers.get('Content-Type')?.startsWith('application/sql')) throw new Error('Il servizio non ha restituito un backup SQL valido.');
    const blob=await response.blob();
    if(!blob.size) throw new Error('Il file del backup è vuoto.');
    const filename=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ||
      'agenda-ruchheim-backup-'+new Date().toISOString().slice(0,10)+'.sql';
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;link.download=filename;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    $('backup-message').textContent='Backup creato. Download avviato; controlla i download del browser.';
  } catch(error) {
    $('backup-message').textContent=error.message;
  } finally {
    backupBusy=false;$('backup-download').disabled=false;
    $('backup-download-label').textContent='Crea e scarica backup SQL';
  }
};


initChurchTools({month:()=>month,onSaved:saved=>{events=[...events.filter(e=>e.id!==saved.id),saved];},onFinished:()=>{fillTypes();render();}});

