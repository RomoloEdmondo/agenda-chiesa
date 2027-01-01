import {markDialogFormClean} from './dialog-scroll-lock.js';
import {isAdmin, jsonApi} from './session.js';
import {palette} from './event-types.js';
import {notice} from './toast.js';

const groupColor=value=>Object.hasOwn(palette,value) ? value : 'gray';

const byId=id=>document.getElementById(id);
const endpoint='/api/service-groups';
const fullName=person=>person.firstName+' '+person.lastName;
const namePart=value=>value.trim().normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('it');
const nameKey=(first,last)=>JSON.stringify([namePart(first),namePart(last)]);
const personCount=count=>count===1 ? '1 membro' : count+' membri';
const sortText=(a,b)=>a.localeCompare(b,'it',{sensitivity:'base'});
const matches=(value,query)=>value.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'));
const icons={
  previous:'<path d="m15 6-6 6 6 6"/>',
  next:'<path d="m9 6 6 6-6 6"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  edit:'<path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/>'
};

function element(tag,text='',className='') {
  const node=document.createElement(tag);
  node.textContent=text;
  if (className) node.className=className;
  return node;
}

function iconButton(kind,label,action) {
  const button=element('button','','square');
  button.type='button';
  button.title=label;
  button.setAttribute('aria-label',label);
  button.innerHTML='<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[kind]+'</svg>';
  button.onclick=action;
  return button;
}

let groups=[], members=[], accounts=[], view='groups', ready=false, loading=false;
let editingGroup, editingMember, selected=new Map();
let movingGroup=false;

async function moveGroup(group,direction) {
  if(movingGroup || loading || !isAdmin())return;
  const index=groups.findIndex(item=>item.id===group.id);
  const target=index+direction;
  if(index<0 || target<0 || target>=groups.length)return;
  const before=groups.map(item=>item.id);
  const order=[...before];
  [order[index],order[target]]=[order[target],order[index]];
  movingGroup=true;
  renderGroups();
  try {
    await jsonApi(endpoint,{action:'reorderGroups',before,order});
    const positions=new Map(order.map((id,index)=>[id,index]));
    groups.sort((a,b)=>(positions.get(a.id)??Infinity)-(positions.get(b.id)??Infinity));
    renderMembers();
    notice('Ordine salvato per tutti.');
  } catch(error) {
    notice(error.message,'error');
    if(error.status===409)await loadServiceGroups('',view);
  } finally {
    movingGroup=false;
    renderGroups();
    const card=byId('sg-groups').querySelector('[data-group-id="'+CSS.escape(group.id)+'"]');
    const button=card?.querySelector(direction<0?'.sg-order-prev':'.sg-order-next');
    const alternate=card?.querySelector(direction<0?'.sg-order-next':'.sg-order-prev');
    (button?.disabled?alternate:button)?.focus({preventScroll:true});
  }
}

function orderButtons(group,index) {
  const buttons=element('div','','sg-order-buttons');
  const previous=iconButton('previous','Sposta prima · '+group.name,()=>moveGroup(group,-1));
  const next=iconButton('next','Sposta dopo · '+group.name,()=>moveGroup(group,1));
  previous.classList.add('sg-order-prev');
  next.classList.add('sg-order-next');
  previous.disabled=movingGroup || index===0;
  next.disabled=movingGroup || index===groups.length-1;
  buttons.append(previous,next);
  return buttons;
}

let tooltip, tooltipAnchor, tooltipTimer;

function hideGroupInfo() {
  clearTimeout(tooltipTimer);
  tooltipAnchor?.removeAttribute('aria-describedby');
  tooltipAnchor=undefined;
  if (tooltip) tooltip.hidden=true;
}

function deferHideGroupInfo() {
  clearTimeout(tooltipTimer);
  tooltipTimer=setTimeout(hideGroupInfo,180);
}

function showGroupInfo(button,group) {
  hideGroupInfo();
  if (!tooltip) {
    tooltip=element('div','','sg-info-tooltip');
    tooltip.id='sg-info-tooltip';
    tooltip.setAttribute('role','tooltip');
    tooltip.onpointerenter=()=>clearTimeout(tooltipTimer);
    tooltip.onpointerleave=deferHideGroupInfo;
    document.body.append(tooltip);
  }
  tooltipAnchor=button;
  button.setAttribute('aria-describedby',tooltip.id);
  tooltip.dataset.color=groupColor(group.color);
  tooltip.replaceChildren(element('strong',group.name),element('p',group.details || 'Nessuna informazione inserita.'),element('small','Apri per leggere tutti i dettagli.'));
  tooltip.hidden=false;
  const anchor=button.getBoundingClientRect(), box=tooltip.getBoundingClientRect();
  tooltip.style.left=Math.max(10,Math.min(anchor.right-box.width,window.innerWidth-box.width-10))+'px';
  tooltip.style.top=(anchor.bottom+8+box.height<=window.innerHeight-10
    ? anchor.bottom+8 : Math.max(10,anchor.top-box.height-8))+'px';
}

function groupInfoButton(group) {
  const button=iconButton('info','Informazioni · '+group.name,()=>{
    hideGroupInfo();
    byId('sg-details-heading').textContent=group.name;
    byId('sg-details-text').textContent=group.details || 'Nessuna informazione per questo gruppo.';
    byId('sg-group-details').showModal();
  });
  button.removeAttribute('title');
  button.setAttribute('aria-haspopup','dialog');
  button.classList.add('sg-info-button');
  button.onpointerenter=event=>{ if (event.pointerType==='mouse') showGroupInfo(button,group); };
  button.onpointerleave=deferHideGroupInfo;
  button.onfocus=()=>{ if (button.matches(':focus-visible')) showGroupInfo(button,group); };
  button.onblur=hideGroupInfo;
  return button;
}

function membershipChips(personId) {
  const chips=element('div','','sg-chips');
  for (const group of groups) {
    const assignment=group.members.find(member=>member.memberId===personId);
    if (assignment) {
      const chip=element('span',group.name,'sg-chip');
      chip.dataset.color=groupColor(group.color);
      if (assignment.leader) {
        chip.classList.add('sg-chip-leader');
        chip.setAttribute('aria-label',group.name+' · Responsabile');
        chip.title=group.name+' · Responsabile';
      }
      chips.append(chip);
    }
  }
  if (!chips.childElementCount) chips.append(element('span','Nessun gruppo','sg-empty'));
  return chips;
}

function renderGroups() {
  const target=byId('sg-groups');
  hideGroupInfo();
  const count=byId('sg-group-count');
  count.textContent=String(groups.length);
  count.hidden=false;
  const membersById=new Map(members.map(person=>[person.id,person]));
  target.replaceChildren(...groups.map((group,index)=>{
    const card=element('article','','sg-card');
    card.dataset.groupId=group.id;
    card.dataset.color=groupColor(group.color);
    const head=element('header','','sg-card-head');
    const title=element('div','','sg-card-title');
    const count=group.members?.length ?? group.memberCount;
    const countLabel=group.idealSize ? count+' / '+group.idealSize+' membri' : personCount(count);
    const meta=element('div','','sg-card-meta');
    meta.append(element('span',countLabel,'sg-count'));
    title.append(element('h3',group.name),meta);
    if (group.idealSize) {
      const progress=element('progress','','sg-members-progress');
      progress.max=group.idealSize;
      progress.value=Math.min(count,group.idealSize);
      progress.setAttribute('aria-label',count+' membri su '+group.idealSize+' previsti');
      meta.append(progress);
    }
    const actions=element('div','','sg-card-actions');
    const mail=iconButton('mail','Scrivi al gruppo · '+group.name,()=>openGroupMail(group));
    mail.classList.add('sg-group-mail');
    mail.setAttribute('aria-haspopup','dialog');
    if(isAdmin()){
      actions.append(mail);
      actions.append(groupInfoButton(group),iconButton('edit','Modifica · '+group.name,()=>openGroup(group)));
      if(groups.length>1) actions.prepend(orderButtons(group,index));
    }
    head.append(title,actions);
    card.append(head);
    if (!isAdmin()) {
      const button=element('button','Scrivi al gruppo','plain sg-mail-card-action');
      button.type='button';button.onclick=()=>openGroupMail(group);
      card.append(button);
      return card;
    }
    if (!count) {
      card.append(element('p','Nessun membro assegnato.','sg-empty'));
      return card;
    }
    const assignments=[...group.members].sort((a,b)=>Number(b.leader)-Number(a.leader) ||
      sortText(fullName(membersById.get(a.memberId)),fullName(membersById.get(b.memberId))));
    const body=element('div','','sg-card-body');
    const names=element('ul','','sg-names');
    names.setAttribute('aria-label','Membri del gruppo');
    for (const {memberId,leader} of assignments) {
      const row=element('li','','sg-person');
      const person=membersById.get(memberId);
      row.append(element(leader?'strong':'span',fullName(person),'sg-name'));
      if (leader) row.append(element('span',' (responsabile)','services-sr-only'));
      names.append(row);
    }
    body.append(names);
    card.append(body);
    return card;
  }));
  if (!groups.length) target.append(element('p',isAdmin()?'Nessun gruppo creato.':'Nessun gruppo associato al tuo account.','sg-empty'));
}

// Native select remains the state source; the custom disclosure gives the menu
// consistent spacing, keyboard access and rounded styling on every platform.
const directoryDropdowns=['sg-filter-group','sg-sort-members'];
function syncDirectoryDropdown(id) {
  const select=byId(id),details=byId(id+'-dropdown'),summary=details.querySelector('summary'),menu=details.querySelector('.sg-dropdown-menu');
  const current=select.selectedOptions[0];
  summary.querySelector('.sg-dropdown-value').textContent=current?.textContent||'';
  summary.setAttribute('aria-label',select.getAttribute('aria-label')+': '+(current?.textContent||''));
  const options=[...select.options];
  const signature=JSON.stringify(options.map(option=>[option.value,option.textContent]));
  if(menu.dataset.signature!==signature){
    menu.dataset.signature=signature;
    menu.replaceChildren(...options.map(option=>{
      const button=element('button',option.textContent,'sg-dropdown-option');
      button.type='button';
      button.dataset.value=option.value;
      button.onclick=()=>{
        select.value=option.value;
        details.open=false;
        summary.focus({preventScroll:true});
        renderMembers();
      };
      return button;
    }));
  }
  for(const button of menu.children)button.setAttribute('aria-pressed',String(button.dataset.value===select.value));
}
function bindDirectoryDropdowns(){
  for(const id of directoryDropdowns){
    const details=byId(id+'-dropdown'),summary=details.querySelector('summary');
    details.addEventListener('toggle',()=>{
      if(details.open)for(const other of directoryDropdowns)if(other!==id)byId(other+'-dropdown').open=false;
    });
    details.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&details.open){event.preventDefault();details.open=false;summary.focus();return;}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      event.preventDefault();
      details.open=true;
      const options=[...details.querySelectorAll('.sg-dropdown-option')];
      const index=options.indexOf(document.activeElement);
      const next=event.key==='Home'?0:event.key==='End'?options.length-1:event.key==='ArrowDown'?(index+1)%options.length:index<0?options.length-1:(index-1+options.length)%options.length;
      options[next]?.focus();
    });
  }
  document.addEventListener('pointerdown',event=>{
    for(const id of directoryDropdowns){
      const details=byId(id+'-dropdown');
      if(!details.contains(event.target))details.open=false;
    }
  });
  document.addEventListener('focusin',event=>{
    for(const id of directoryDropdowns){
      const details=byId(id+'-dropdown');
      if(!details.contains(event.target))details.open=false;
    }
  });
}
function memberAge(birthDate){
  if(!birthDate)return null;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format();
  const year=Number(today.slice(0,4))-Number(birthDate.slice(0,4));
  return year-(today.slice(5)<birthDate.slice(5)?1:0);
}
function sortedMembers(people,order){
  const byLast=(a,b)=>sortText(a.lastName,b.lastName)||sortText(a.firstName,b.firstName);
  const byFirst=(a,b)=>sortText(a.firstName,b.firstName)||sortText(a.lastName,b.lastName);
  const counts=new Map();
  for(const group of groups)for(const {memberId} of group.members)counts.set(memberId,(counts.get(memberId)||0)+1);
  const count=person=>counts.get(person.id)||0;
  const byBirth=(a,b,youngest)=>{
    if(!a.birthDate||!b.birthDate)return Number(!a.birthDate)-Number(!b.birthDate);
    return youngest?b.birthDate.localeCompare(a.birthDate):a.birthDate.localeCompare(b.birthDate);
  };
  const comparators={
    'last-asc':byLast,'last-desc':(a,b)=>-byLast(a,b),
    'first-asc':byFirst,'first-desc':(a,b)=>-byFirst(a,b),
    'groups-desc':(a,b)=>count(b)-count(a)||byLast(a,b),
    'groups-asc':(a,b)=>count(a)-count(b)||byLast(a,b),
    'age-desc':(a,b)=>byBirth(a,b,false)||byLast(a,b),
    'age-asc':(a,b)=>byBirth(a,b,true)||byLast(a,b)
  };
  return [...people].sort(comparators[order]||byLast);
}

function renderMembers() {
  const target=byId('sg-members');
  const query=byId('sg-find-member').value;
  const filter=byId('sg-filter-group');
  const activeGroup=filter.value;
  filter.replaceChildren(new Option('Tutti i gruppi',''),new Option('Senza gruppo','unassigned'),
    ...[...groups].sort((a,b)=>sortText(a.name,b.name)).map(group=>new Option(group.name,group.id)));
  filter.value=[...filter.options].some(option=>option.value===activeGroup)?activeGroup:'';
  const memberIds=new Set((filter.value==='unassigned'?groups:groups.filter(group=>group.id===filter.value)).flatMap(group=>group.members.map(member=>member.memberId)));
  const order=byId('sg-sort-members').value;
  const found=sortedMembers(members.filter(person=>matches(fullName(person)+' '+person.lastName+' '+person.firstName,query) &&
    (!filter.value || (filter.value==='unassigned'?!memberIds.has(person.id):memberIds.has(person.id)))),order);
  for(const id of directoryDropdowns)syncDirectoryDropdown(id);
  byId('sg-clear-filters').hidden=!(query.trim()||filter.value);
  const counter=byId('sg-member-count');
  counter.textContent=String(members.length);
  counter.hidden=false;
  counter.setAttribute('aria-label',personCount(members.length)+' in totale');
  byId('sg-search-count').textContent=(query.trim() || filter.value ? found.length+' di '+members.length+' membri' : personCount(members.length))+' · '+byId('sg-sort-members').selectedOptions[0].textContent;
  target.replaceChildren(...found.map(person=>{
    const row=element('article','','sg-member-row');
    row.dataset.memberId=person.id;
    const details=element('div','','sg-member-main');
    const name=element('span','','sg-name');
    name.append(element('strong',person.lastName),document.createTextNode(' '+person.firstName));
    if(order.startsWith('age-')){const age=memberAge(person.birthDate);name.append(element('small',age===null?' · Età non indicata':' · '+age+' anni','sg-age'));}
    details.append(name,membershipChips(person.id));
    row.append(details,iconButton('edit','Modifica · '+fullName(person),()=>openMember(person)));
    return row;
  }));
  if (!found.length) target.append(element('p',members.length ? 'Nessun membro trovato.' : 'Nessun membro ancora registrato.','sg-empty'));
}

function setView(next) {
  hideGroupInfo();
  view=isAdmin()?next:'groups';
  byId('service-groups-panel').querySelector('.sg-toolbar').hidden=!isAdmin();
  byId('sg-title').textContent=view==='members'?'Membri di chiesa':'Gruppi Servizi';
  byId('sg-groups').hidden=view!=='groups';
  byId('sg-directory').hidden=view!=='members';
  for (const button of byId('service-groups-panel').querySelectorAll('[data-sg-view]')) {
    button.setAttribute('aria-pressed',String(button.dataset.sgView===view));
  }
  byId('sg-new').textContent=view==='groups' ? '＋ Nuovo gruppo' : '＋ Nuovo membro';
}

function renderRoster() {
  const query=byId('sg-find-roster').value;
  const target=byId('sg-roster-options');
  const people=members.filter(person=>matches(fullName(person)+' '+person.lastName+' '+person.firstName,query));
  target.replaceChildren(...people.map(person=>{
    const row=element('div','','sg-option');
    const join=element('input'), leader=element('input');
    const label=element('label'), leaderLabel=element('label');
    join.type=leader.type='checkbox';
    join.checked=selected.has(person.id);
    leader.checked=selected.get(person.id)===true;
    leader.disabled=!join.checked;
    leader.setAttribute('aria-label','Responsabile · '+fullName(person));
    join.onchange=()=>{
      if (join.checked) selected.set(person.id,false);
      else selected.delete(person.id);
      leader.disabled=!join.checked;
      leader.checked=false;
    };
    leader.onchange=()=>selected.set(person.id,leader.checked);
    label.append(join,fullName(person));
    leaderLabel.append(leader,'Responsabile');
    row.append(label,leaderLabel);
    return row;
  }));
  if (!people.length) target.append(element('p',members.length ? 'Nessun membro trovato.' : 'Aggiungi prima i membri nell’anagrafica.','sg-empty'));
}

function openGroup(group) {
  hideGroupInfo();
  editingGroup=group;
  const form=byId('sg-group-form');
  form.reset();
  form.elements.name.value=group?.name ?? '';
  form.elements.idealSize.value=group?.idealSize ?? '';
  form.elements.details.value=group?.details ?? '';
  form.elements.color.value=groupColor(group?.color);
  form.querySelector('.sg-delete').hidden=!group;
  form.querySelector('.sg-error').textContent='';
  selected=new Map((group?.members ?? []).map(({memberId,leader})=>[memberId,leader]));
  renderRoster();
  markDialogFormClean(form,()=>JSON.stringify({
    fields:[...new FormData(form)],
    members:[...selected].sort(([a],[b])=>String(a).localeCompare(String(b)))
  }));
  byId('sg-group-heading').textContent=group ? 'Modifica gruppo' : 'Nuovo gruppo';
  byId('sg-group-editor').showModal();
}

function validateMemberForm() {
  const form=byId('sg-member-form');
  const {firstName,lastName,email}=form.elements;
  const first=firstName.value.trim(),last=lastName.value.trim();
  const key=nameKey(first,last);
  const unchanged=editingMember && nameKey(editingMember.firstName,editingMember.lastName)===key;
  const duplicate=first && last && !unchanged && members.find(person=>person.id!==editingMember?.id && nameKey(person.firstName,person.lastName)===key);
  const duplicateText=duplicate?'Esiste già «'+fullName(duplicate)+'». Cerca la sua scheda nell’anagrafica per modificarla.':'';
  lastName.setCustomValidity(duplicateText || (lastName.value && !last?'Inserisci un cognome valido.':''));
  firstName.setCustomValidity(firstName.value && !first?'Inserisci un nome valido.':'');
  for (const field of [firstName,lastName]) field.setAttribute('aria-invalid',String(Boolean(duplicate)));
  const duplicateHint=byId('sg-member-duplicate');
  duplicateHint.textContent=duplicateText;
  duplicateHint.hidden=!duplicateText;
  duplicateHint.dataset.state='error';

  const value=email.value.trim();
  email.setCustomValidity('');
  const valid=Boolean(value) && !email.validity.typeMismatch && value.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const hint=byId('sg-email-check');
  hint.hidden=!value;
  hint.dataset.state=valid?'ok':'error';
  hint.textContent=valid?'Formato email valido.':!value.includes('@')?'Manca la @ nell’indirizzo email.':'Inserisci un indirizzo completo, ad esempio nome@esempio.it.';
  email.setCustomValidity(value && !valid?hint.textContent:'');
  email.setAttribute('aria-invalid',String(Boolean(value && !valid)));
}

function openMember(person) {
  editingMember=person;
  const form=byId('sg-member-form');
  form.reset();
  for (const field of ['firstName','lastName','email','birthDate']) form.elements[field].value=person?.[field] ?? '';
  const account=form.elements.accountEmail;
  account.replaceChildren(new Option('Nessun account collegato',''),...accounts
    .filter(item=>(item.active && !item.memberId) || item.email===person?.accountEmail)
    .map(item=>new Option(item.email+(item.active?'':' (disattivato)'),item.email)));
  account.value=person?.accountEmail ?? '';
  form.elements.birthDate.max=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format();
  form.querySelector('.sg-delete').hidden=!person;
  form.querySelector('.sg-error').textContent='';
  byId('sg-member-editor-groups').replaceChildren(...(person ? [element('strong','Gruppi di appartenenza'),membershipChips(person.id)] : []));
  validateMemberForm();
  markDialogFormClean(form);
  byId('sg-member-heading').textContent=person ? 'Modifica membro' : 'Nuovo membro';
  byId('sg-member-editor').showModal();
}

function showSavedMember(member,creating) {
  for(const account of accounts){
    if(account.email===member.accountEmail)account.memberId=member.id;
    else if(account.memberId===member.id)account.memberId=null;
  }
  members=members.filter(person=>person.id!==member.id);
  members.push(member);
  members.sort((a,b)=>sortText(a.lastName,b.lastName)||sortText(a.firstName,b.firstName));
  if (creating) {
    byId('sg-find-member').value='';
    byId('sg-filter-group').value='';
  }
  renderMembers();
  renderGroups();
  notice(creating ? 'Membro aggiunto.' : 'Membro aggiornato.');
  if (creating) {
    const row=byId('sg-members').querySelector('[data-member-id="'+CSS.escape(member.id)+'"]');
    if (row) {
      row.tabIndex=-1;
      row.focus({preventScroll:true});
      row.scrollIntoView({block:'nearest'});
    }
  }
}

async function change(form,action,record,fields={}) {
  const submit=form.querySelector('button[type=submit]');
  if (submit.disabled) return;
  const dialog=form.closest('dialog');
  const controls=[submit,form.querySelector('.sg-delete'),dialog.querySelector('[method=dialog] button')];
  for (const control of controls) control.disabled=true;
  const message=form.querySelector('.sg-error');
  message.textContent='';
  try {
    const result=await jsonApi(endpoint,{action,...fields,...(record && {id:record.id,version:record.version})});
    dialog.close();
    if (action==='saveMember' && result.member) showSavedMember(result.member,!record);
    else {
      if (action==='saveMember' && !record) byId('sg-find-member').value='';
      await loadServiceGroups('Modifiche salvate.');
    }
  } catch (error) {
    if (error.status===409) {
      await loadServiceGroups();
      if (action==='saveMember') validateMemberForm();
    }
    message.textContent=error.message;
  } finally {
    for (const control of controls) control.disabled=false;
  }
}

let mailDraft;
const mailEndpoint='/api/group-mail';
const mailQuery=(group,batch)=>mailEndpoint+'?'+new URLSearchParams(batch?{group,batch}:{group});

function renderMailRecipients(preview) {
  const valid=preview.members.filter(member=>!member.reason);
  const excluded=preview.members.filter(member=>member.reason);
  const count=preview.recipientCount;
  byId('sg-mail-group').textContent=preview.name;
  byId('sg-mail-recipient-count').textContent=count===1?'1 indirizzo destinatario':count+' indirizzi destinatari';
  byId('sg-mail-recipients').replaceChildren(...valid.map(member=>element('li',member.name)));
  byId('sg-mail-excluded-wrap').hidden=!excluded.length;
  byId('sg-mail-excluded').replaceChildren(...excluded.map(member=>element('li',member.name+' · '+member.reason)));
  byId('sg-mail-preview').hidden=false;
}
function renderMailFiles(draft) {
  const list=byId('sg-mail-file-list');
  list.hidden=!draft.files.length;
  list.replaceChildren(...draft.files.map((file,index)=>{
    const row=element('li');
    const remove=element('button','×','plain');
    remove.type='button';
    remove.setAttribute('aria-label','Rimuovi '+file.name);
    remove.disabled=draft.busy || Boolean(draft.retryPayload);
    remove.onclick=()=>{draft.files.splice(index,1);renderMailFiles(draft);};
    row.append(element('span',file.name),remove);
    return row;
  }));
}
function setMailState(draft) {
  const form=byId('sg-mail-form');
  const locked=draft.busy || Boolean(draft.batch || draft.retryPayload);
  for(const field of [form.elements.subject,form.elements.body,byId('sg-mail-files')])field.disabled=locked;
  byId('sg-mail-close').disabled=draft.busy;
  byId('sg-mail-cancel').disabled=draft.busy;
  byId('sg-mail-send').disabled=draft.busy || !draft.preview?.recipientCount;
  byId('sg-mail-send').dataset.mailAction=draft.batch || draft.retryPayload ? 'refresh' : 'send';
  byId('sg-mail-send-label').textContent=draft.batch?'Aggiorna stato':draft.retryPayload?'Verifica o riprova':'Invia al gruppo';
  renderMailFiles(draft);
}
async function loadMailRecipients(draft) {
  draft.preview=null;
  byId('sg-mail-preview').hidden=true;
  setMailState(draft);
  try {
    const preview=await jsonApi(mailQuery(draft.group.id));
    if(mailDraft!==draft)return;
    draft.preview=preview;
    renderMailRecipients(preview);
    byId('sg-mail-status').textContent=preview.recipientCount?'':'Non ci sono indirizzi validi in questo gruppo.';
  } catch(error) {
    if(mailDraft===draft)byId('sg-mail-status').textContent=error.message;
  } finally {
    if(mailDraft===draft)setMailState(draft);
  }
}
function openGroupMail(group) {
  const dialog=byId('sg-mail-dialog'),form=byId('sg-mail-form');
  if(dialog.open)return;
  form.reset();
  const draft={group,files:[],id:crypto.randomUUID()};
  mailDraft=draft;
  byId('sg-mail-group').textContent=group.name;
  byId('sg-mail-status').textContent='Caricamento destinatari…';
  markDialogFormClean(form,()=>JSON.stringify([form.elements.subject.value,form.elements.body.value,draft.files.map(file=>[file.name,file.size,file.lastModified])]));
  dialog.showModal();
  form.elements.subject.focus();
  loadMailRecipients(draft);
}
function encodeMailFile(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve({name:file.name,data:String(reader.result).split(',')[1]});
    reader.onerror=()=>reject(new Error('Impossibile leggere '+file.name+'.'));
    reader.readAsDataURL(file);
  });
}
function showMailStatus(result) {
  const states=result.statuses;
  const labels=[['pending','in coda'],['sending','in invio'],['sent','inviate'],['failed','rifiutate'],['unknown','con esito da verificare'],['cancelled','annullate']];
  byId('sg-mail-status').textContent=labels.filter(([state])=>states[state]).map(([state,label])=>states[state]+' '+label).join(' · ');
}
function bindGroupMail() {
  const dialog=byId('sg-mail-dialog'),form=byId('sg-mail-form'),fileInput=byId('sg-mail-files'),status=byId('sg-mail-status');
  const close=()=>{if(!mailDraft?.busy)dialog.close();};
  byId('sg-mail-close').onclick=byId('sg-mail-cancel').onclick=close;
  dialog.addEventListener('cancel',event=>{if(mailDraft?.busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{if(!dialog.open)mailDraft=null;});
  fileInput.onchange=()=>{
    const draft=mailDraft;
    if(!draft || draft.busy)return;
    const files=[...draft.files,...fileInput.files];
    fileInput.value='';
    if(files.length>5 || files.reduce((total,file)=>total+file.size,0)>1048576 ||
        files.some(file=>!file.size || file.name.length>150 || !/\.(pdf|png|jpe?g|webp|txt|csv|docx|xlsx|pptx)$/i.test(file.name))){
      status.textContent='Scegli al massimo 5 file PDF, immagini, documenti Office, TXT o CSV, per un totale di 1 MB.';
      return;
    }
    draft.files=files;
    status.textContent='';
    renderMailFiles(draft);
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const draft=mailDraft;
    if(!draft || draft.busy || !draft.preview?.recipientCount)return;
    draft.busy=true;
    setMailState(draft);
    status.textContent=draft.batch?'Controllo dello stato…':'Registrazione dell’invio…';
    try {
      if(draft.batch){
        showMailStatus(await jsonApi(mailQuery(draft.group.id,draft.batch)));
        return;
      }
      draft.retryPayload??={
        id:draft.id,groupId:draft.group.id,revision:draft.preview.revision,
        subject:form.elements.subject.value,body:form.elements.body.value,
        attachments:await Promise.all(draft.files.map(encodeMailFile))
      };
      const result=await jsonApi(mailEndpoint,draft.retryPayload);
      draft.batch=result.id;
      draft.retryPayload=null;
      markDialogFormClean(form);
      showMailStatus(result);
    } catch (error) {
      status.textContent=error.message;
      if(error.status && !draft.batch){
        draft.retryPayload=null;
        if(error.status===409){
          await loadMailRecipients(draft);
          if(draft.preview?.recipientCount)status.textContent=error.message;
        }
      } else if(draft.retryPayload) {
        status.textContent='Risposta non ricevuta. Usa «Verifica o riprova» per controllare lo stesso invio.';
      }
    } finally {
      draft.busy=false;
      setMailState(draft);
    }
  };
}

function bindControls() {
  bindGroupMail();
  for (const button of byId('service-groups-panel').querySelectorAll('[data-sg-view]')) {
    button.onclick=()=>{
      const url=new URL(location.href);
      if (button.dataset.sgView==='members') url.searchParams.set('vista','membri');
      else url.searchParams.delete('vista');
      window.dispatchEvent(new CustomEvent('agenda:navigate',{detail:url.href}));
    };
  }
  byId('sg-new').onclick=()=>view==='groups' ? openGroup() : openMember();
  byId('sg-find-member').oninput=renderMembers;
  byId('sg-filter-group').onchange=renderMembers;
  byId('sg-sort-members').onchange=renderMembers;
  byId('sg-clear-filters').onclick=()=>{
    byId('sg-find-member').value='';byId('sg-filter-group').value='';renderMembers();byId('sg-find-member').focus();
  };
  bindDirectoryDropdowns();
  byId('sg-find-roster').oninput=renderRoster;
  for (const [color,label] of Object.entries(palette)) {
    const option=element('label','','sg-color-option');
    option.dataset.color=color;
    const input=element('input');
    input.type='radio';
    input.name='color';
    input.value=color;
    input.required=true;
    option.append(input,element('span',label));
    byId('sg-color-options').append(option);
  }
  window.addEventListener('resize',hideGroupInfo);
  document.addEventListener('scroll',hideGroupInfo,true);
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape') hideGroupInfo();
  });
  const groupForm=byId('sg-group-form'), memberForm=byId('sg-member-form');
  for (const form of [groupForm,memberForm]) form.closest('dialog').addEventListener('cancel',event=>{
    if (form.querySelector('button[type=submit]').disabled) event.preventDefault();
  });
  groupForm.onsubmit=event=>{
    event.preventDefault();
    const {name,idealSize,details,color}=Object.fromEntries(new FormData(groupForm));
    change(groupForm,'saveGroup',editingGroup,{
      name,details,color,idealSize:idealSize ? Number(idealSize) : null,
      members:[...selected].map(([memberId,leader])=>({memberId,leader}))
    });
  };
  memberForm.addEventListener('input',validateMemberForm);
  memberForm.onsubmit=event=>{
    event.preventDefault();
    validateMemberForm();
    if (!memberForm.reportValidity()) return;
    change(memberForm,'saveMember',editingMember,Object.fromEntries(new FormData(memberForm)));
  };
  groupForm.querySelector('.sg-delete').onclick=()=>{
    if (confirm('Eliminare il gruppo «'+editingGroup.name+'»?')) change(groupForm,'deleteGroup',editingGroup);
  };
  memberForm.querySelector('.sg-delete').onclick=()=>{
    if (confirm('Eliminare «'+fullName(editingMember)+'» dall’anagrafica e da tutti i suoi gruppi?')) change(memberForm,'deleteMember',editingMember);
  };
}

export function switchServiceGroupsView(next) {
  if (ready) setView(next);
  else return loadServiceGroups('',next);
}

export async function loadServiceGroups(message='',next=view) {
  setView(next);
  if (loading) return;
  const status=byId('sg-status');
  loading=true;
  status.textContent='Caricamento…';
  try {
    const result=await jsonApi(endpoint);
    accounts=result.accounts ?? [];
    members=result.members.sort((a,b)=>sortText(a.lastName,b.lastName)||sortText(a.firstName,b.firstName));
    groups=result.groups;
    if (!ready) bindControls();
    ready=true;
    renderGroups();
    if(isAdmin())renderMembers();
    setView(view);
    byId('sg-new').disabled=false;
    status.textContent='';
    if(message)notice(message);
  } catch (error) { status.textContent='';notice(error.message,'error'); }
  finally { loading=false; }
}
