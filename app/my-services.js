import {serviceRoleIcon} from './service-role-icons.js';
import {jsonApi} from './session.js';
import {notice} from './toast.js';
import {calendarEventColor} from './event-types.js';

const byId=id=>document.getElementById(id);
const endpoint='/api/my-services';
const dateLabel=new Intl.DateTimeFormat('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const shortMonth=new Intl.DateTimeFormat('it-IT',{month:'short',timeZone:'UTC'});
const dateObject=date=>new Date(date+'T12:00:00Z');
let subscription=false,link='',busy=false,ready=false,showPast=false;
let eventTypes=[];

function element(tag,value,cls) {
  const node=document.createElement(tag);
  if(value)node.textContent=value;
  if(cls)node.className=cls;
  return node;
}

function renderEvents(events,listId='my-services-list') {
  byId(listId).replaceChildren(...events.map(event=>{
    const row=element('li','','my-service-card panel');
    row.dataset.color=calendarEventColor({type:event.type},eventTypes);
    const day=element('div','','my-service-date');
    day.setAttribute('aria-hidden','true');
    day.append(element('strong',String(Number(event.date.slice(8)))),element('span',shortMonth.format(dateObject(event.date))));
    const detail=element('div','','my-service-detail');
    const date=dateLabel.format(dateObject(event.date));
    const dates=event.end!==event.date?date+' – '+dateLabel.format(dateObject(event.end)):date;
    const time=event.time?event.time+(event.endTime?' – '+event.endTime:''):'Orario da definire';
    const duties=element('div','','my-service-duties');
    for(const duty of event.duties){
      const badge=element('span',duty);
      badge.dataset.role=duty==='Relatore'?'speaker':'responsible';
      badge.insertAdjacentHTML('afterbegin',serviceRoleIcon(badge.dataset.role));
      duties.append(badge);
    }
    const heading=element('div','','my-service-heading');
    heading.append(element('h2',event.title),duties);
    detail.append(heading,element('p',dates+' · '+time,'muted'),element('p',event.place,'muted'));
    row.append(day,detail);
    return row;
  }));
}

function renderSubscription() {
  const create=byId('my-services-feed-create'),revoke=byId('my-services-feed-revoke');
  create.textContent=subscription?'Rigenera link':'Genera link personale';
  create.hidden=Boolean(link);
  revoke.hidden=!subscription;
  byId('my-services-feed-badge').hidden=!subscription;
  create.disabled=revoke.disabled=busy;
  byId('my-services-refresh').disabled=busy;
  byId('my-services-past-toggle').disabled=busy;
  byId('my-services-feed-link').hidden=!link;
  byId('my-services-feed-url').value=link;
  const apple=byId('my-services-apple');
  if(link)apple.href=link.replace(/^https:/,'webcal:');
  else apple.removeAttribute('href');
}

async function changeFeed(action) {
  if(busy)return;
  if(subscription&&!confirm(action==='revoke'
    ? 'Revocare il link? I calendari già collegati smetteranno di ricevere aggiornamenti.'
    : 'Rigenerare il link? Dovrai aggiornare il collegamento nei tuoi calendari.'))return;
  busy=true;
  const status=byId('my-services-feed-status');
  status.textContent='';
  renderSubscription();
  try {
    const data=await jsonApi(endpoint,{action});
    subscription=data.subscribed;
    link=data.url||'';
    status.textContent=subscription?'Link personale attivo.':'Link revocato.';
  } catch (error) {
    status.textContent=error.message;
  } finally {
    busy=false;
    renderSubscription();
  }
}

let personalUrl='';
const personSlug=name=>String(name??'').normalize('NFD').replace(/\p{Diacritic}/gu,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

function bind() {
  byId('my-services-copy-page').onclick=async()=>{
    if(!personalUrl)return;
    try{
      await navigator.clipboard.writeText(personalUrl);
      notice('Link copiato.');
    }catch{
      window.prompt('Copia il link della pagina',personalUrl);
    }
  };
  byId('my-services-refresh').onclick=loadMyServices;
  byId('my-services-past-toggle').onclick=()=>{
    showPast=!showPast;
    const toggle=byId('my-services-past-toggle');
    byId('my-services-past-toggle-label').textContent=showPast?'Nascondi passati':'Mostra passati';
    toggle.setAttribute('aria-expanded',String(showPast));
    if(showPast)loadMyServices();
    else byId('my-services-past').hidden=true;
  };
  byId('my-services-feed-create').onclick=()=>changeFeed('create');
  byId('my-services-feed-revoke').onclick=()=>changeFeed('revoke');
  byId('my-services-feed-copy').onclick=async()=>{
    if(!link)return;
    const status=byId('my-services-feed-status');
    try {
      await navigator.clipboard.writeText(link);
      status.textContent='Link copiato.';
    } catch {
      const field=byId('my-services-feed-url');
      field.focus();
      field.select();
      status.textContent='Link selezionato. Copialo dal campo.';
    }
  };
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&!byId('my-services-page').hidden)loadMyServices();
  });
}

export async function loadMyServices() {
  if(!ready){bind();ready=true;}
  if(busy)return;
  busy=true;
  const refresh=byId('my-services-refresh');
  refresh.setAttribute('aria-busy','true');
  renderSubscription();
  const status=byId('my-services-status');
  status.textContent='Caricamento…';
  try {
    const [result,catalog]=await Promise.all([
      jsonApi(showPast?endpoint+'?past=1':endpoint),
      jsonApi('/api/catalog').catch(()=>eventTypes)
    ]);
    eventTypes=catalog;
    const slug=personSlug(result.name);
    const requested=new URL(location.href).searchParams.get('persona');
    const differentPerson=result.linked && slug && requested && requested!==slug;
    byId('my-services-own-link').hidden=!differentPerson;
    const url=new URL('./i-miei-servizi.html',location.href);
    if(slug)url.searchParams.set('persona',slug);
    personalUrl=url.href;
    byId('my-services-copy-page').hidden=!result.linked || Boolean(differentPerson);
    if(differentPerson){
      byId('my-services-past-toggle').hidden=true;
      byId('my-services-past').hidden=true;
      byId('my-services-subscription').hidden=true;
      renderEvents([]);
      status.textContent='Questo link appartiene a un altro membro.';
      return;
    }
    byId('my-services-past-toggle').hidden=!result.linked;
    const showHistory=result.linked && showPast;
    byId('my-services-past').hidden=!showHistory;
    if(showHistory){
      const past=[...(result.pastEvents??[])].reverse();
      renderEvents(past,'my-services-past-list');
      byId('my-services-past-status').textContent=past.length?'':'Non hai incarichi passati registrati.';
    }
    subscription=result.subscribed;
    if(!subscription || !result.linked)link='';
    renderEvents(result.events);
    byId('my-services-subscription').hidden=!result.linked;
    const count=result.events.length;
    status.textContent=!result.linked?'Chiedi a un amministratore di collegare il tuo account alla scheda membro.'
      :count===0?'Non hai incarichi in programma.':count===1?'1 incarico in programma':count+' incarichi in programma';
    byId('my-services-feed-status').textContent=subscription&&!link
      ? 'Hai già un link attivo. Per ottenere un nuovo link puoi rigenerarlo.'
      :subscription?'Link personale attivo.':'';
  } catch(error) {
    byId('my-services-copy-page').hidden=true;
    byId('my-services-own-link').hidden=true;
    renderEvents([]);
    byId('my-services-past').hidden=true;
    link='';
    byId('my-services-subscription').hidden=true;
    status.textContent=error.message;
  } finally {
    busy=false;
    refresh.removeAttribute('aria-busy');
    renderSubscription();
  }
}
