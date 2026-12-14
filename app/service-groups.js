import {markDialogFormClean} from './dialog-scroll-lock.js';
import {jsonApi} from './session.js';
import {palette} from './event-types.js';

const groupColor=value=>Object.hasOwn(palette,value) ? value : 'gray';

const byId=id=>document.getElementById(id);
const endpoint='/api/service-groups';
const fullName=person=>person.firstName+' '+person.lastName;
const personCount=count=>count===1 ? '1 membro' : count+' membri';
const sortText=(a,b)=>a.localeCompare(b,'it',{sensitivity:'base'});
const matches=(value,query)=>value.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'));
const icons={
  move:'<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="3"/>',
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

let groups=[], members=[], view='groups', ready=false, loading=false;
let editingGroup, editingMember, selected=new Map();
const orderKey='agenda.serviceGroups.order';
let movingGroup=null, preferredOrder=[];
try {
  const saved=JSON.parse(localStorage.getItem(orderKey) || '[]');
  if (Array.isArray(saved)) preferredOrder=saved;
} catch {}

const cardObserver=typeof ResizeObserver==='function' ? new ResizeObserver(entries=>{
  for (const {target} of entries) target.style.gridRowEnd='span '+Math.ceil(target.offsetHeight+12);
}) : null;

function selectMove(group) {
  movingGroup=group;
  byId('sg-move-help').hidden=!group;
  byId('sg-move-label').textContent=group ? 'Sposta «'+group.name+'» prima o dopo un altro gruppo.' : '';
  for (const card of byId('sg-groups').querySelectorAll('.sg-card')) {
    const source=group?.id===card.dataset.groupId;
    card.toggleAttribute('data-moving',source);
    card.querySelector('.sg-move-handle')?.setAttribute('aria-pressed',String(source));
    const slots=card.querySelector('.sg-drop-slots');
    if (slots) {
      slots.hidden=!group || source;
      if (!group) slots.querySelector('.is-target')?.classList.remove('is-target');
    }
  }
}

function movedGroups(list,source,target,after) {
  const item=list.find(group=>group.id===source);
  if (!item || source===target) return list;
  const reordered=list.filter(group=>group.id!==source);
  const position=reordered.findIndex(group=>group.id===target);
  if (position<0) return list;
  reordered.splice(position+Number(after),0,item);
  return reordered;
}

function moveGroup(target,after) {
  if (!movingGroup) return;
  const source=movingGroup.id;
  const reordered=movedGroups(groups,source,target,after);
  selectMove(null);
  if (reordered.every((group,index)=>group===groups[index])) return;
  groups=reordered;
  preferredOrder=groups.map(group=>group.id);
  let message='Ordine salvato su questo browser.';
  try {
    localStorage.setItem(orderKey,JSON.stringify(preferredOrder));
  } catch {
    message='Ordine aggiornato per questa sessione.';
  }
  renderGroups();
  renderMembers();
  byId('sg-groups').querySelector('[data-group-id="'+CSS.escape(source)+'"] .sg-move-handle')?.focus({preventScroll:true});
  byId('sg-status').textContent=message;
}

function moveHandle(group) {
  const handle=iconButton('move','Sposta · '+group.name,()=>{
    selectMove(movingGroup?.id===group.id ? null : group);
  });
  handle.classList.add('sg-move-handle');
  handle.setAttribute('aria-pressed','false');
  handle.draggable=true;
  handle.ondragstart=event=>{
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData('text/plain',group.id);
    selectMove(group);
  };
  handle.ondragend=()=>selectMove(null);
  return handle;
}

function dropSlots(group) {
  const slots=element('div','','sg-drop-slots');
  slots.hidden=true;
  for (const after of [false,true]) {
    const label=after ? 'Dopo' : 'Prima';
    const slot=element('button',label,'sg-drop-slot');
    slot.type='button';
    slot.setAttribute('aria-label','Inserisci '+label.toLowerCase()+' di '+group.name);
    slot.onclick=()=>moveGroup(group.id,after);
    slot.ondragover=event=>{
      if (!movingGroup) return;
      event.preventDefault();
      event.dataTransfer.dropEffect='move';
      slot.classList.add('is-target');
    };
    slot.ondragleave=()=>slot.classList.remove('is-target');
    slot.ondrop=event=>{
      event.preventDefault();
      slot.classList.remove('is-target');
      if (event.dataTransfer.getData('text/plain')===movingGroup?.id) moveGroup(group.id,after);
    };
    slots.append(slot);
  }
  return slots;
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
        chip.append(element('span',' · Responsabile','sg-chip-role'));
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
  cardObserver?.disconnect();
  target.classList.toggle('has-masonry',Boolean(cardObserver && groups.length));
  const count=byId('sg-group-count');
  count.textContent=String(groups.length);
  count.hidden=false;
  const membersById=new Map(members.map(person=>[person.id,person]));
  target.replaceChildren(...groups.map(group=>{
    const card=element('article','','sg-card');
    card.dataset.groupId=group.id;
    card.dataset.color=groupColor(group.color);
    const head=element('header','','sg-card-head');
    const title=element('div','','sg-card-title');
    const count=group.members.length;
    const countLabel=group.idealSize ? count+' / '+group.idealSize+' membri' : personCount(count);
    title.append(element('h3',group.name),element('span',countLabel,'sg-count'));
    if (group.idealSize) {
      const progress=element('progress','','sg-members-progress');
      progress.max=group.idealSize;
      progress.value=Math.min(count,group.idealSize);
      progress.setAttribute('aria-label',count+' membri su '+group.idealSize+' previsti');
      title.append(progress);
    }
    const actions=element('div','','sg-card-actions');
    actions.append(groupInfoButton(group),iconButton('edit','Modifica · '+group.name,()=>openGroup(group)));
    if (groups.length>1) head.append(moveHandle(group));
    head.append(title,actions);
    card.append(head);
    if (groups.length>1) card.append(dropSlots(group));
    if (!count) {
      card.append(element('p','Nessun membro assegnato.','sg-empty'));
      return card;
    }
    const names=element('ul','','sg-names');
    const assignments=[...group.members].sort((a,b)=>Number(b.leader)-Number(a.leader) ||
      sortText(fullName(membersById.get(a.memberId)),fullName(membersById.get(b.memberId))));
    for (const {memberId,leader} of assignments) {
      const row=element('li','','sg-person');
      if (leader) row.classList.add('sg-person-leader');
      const person=membersById.get(memberId);
      row.append(element(leader ? 'strong' : 'span',fullName(person),'sg-name'));
      if (leader) row.append(element('span',' (responsabile)','services-sr-only'));
      names.append(row);
    }
    card.append(names);
    return card;
  }));
  if (!groups.length) target.append(element('p','Nessun gruppo creato.','sg-empty'));
  for (const card of target.querySelectorAll('.sg-card')) cardObserver?.observe(card);
  selectMove(null);
}

function renderMembers() {
  const target=byId('sg-members');
  const query=byId('sg-find-member').value;
  const found=members.filter(person=>matches(fullName(person)+' '+person.lastName+' '+person.firstName,query));
  const counter=byId('sg-member-count');
  counter.textContent=String(members.length);
  counter.hidden=false;
  counter.setAttribute('aria-label',personCount(members.length)+' in totale');
  byId('sg-search-count').textContent=query.trim() ? found.length+' di '+personCount(members.length) : '';
  target.replaceChildren(...found.map(person=>{
    const row=element('article','','sg-member-row');
    row.dataset.memberId=person.id;
    const details=element('div','','sg-member-main');
    details.append(element('span',fullName(person),'sg-name'),membershipChips(person.id));
    row.append(details,iconButton('edit','Modifica · '+fullName(person),()=>openMember(person)));
    return row;
  }));
  if (!found.length) target.append(element('p',members.length ? 'Nessun membro trovato.' : 'Nessun membro ancora registrato.','sg-empty'));
}

function setView(next) {
  hideGroupInfo();
  view=next;
  if (view!=='groups') selectMove(null);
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

function openMember(person) {
  editingMember=person;
  const form=byId('sg-member-form');
  form.reset();
  for (const field of ['firstName','lastName','email','birthDate']) form.elements[field].value=person?.[field] ?? '';
  form.elements.birthDate.max=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format();
  form.querySelector('.sg-delete').hidden=!person;
  form.querySelector('.sg-error').textContent='';
  byId('sg-member-editor-groups').replaceChildren(...(person ? [element('strong','Gruppi di appartenenza'),membershipChips(person.id)] : []));
  markDialogFormClean(form);
  byId('sg-member-heading').textContent=person ? 'Modifica membro' : 'Nuovo membro';
  byId('sg-member-editor').showModal();
}

function showSavedMember(member,creating) {
  members=members.filter(person=>person.id!==member.id);
  members.push(member);
  members.sort((a,b)=>sortText(a.lastName,b.lastName)||sortText(a.firstName,b.firstName));
  if (creating) byId('sg-find-member').value='';
  renderMembers();
  renderGroups();
  byId('sg-status').textContent=creating ? 'Membro aggiunto.' : 'Membro aggiornato.';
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
    if (error.status===409) await loadServiceGroups();
    message.textContent=error.message;
  } finally {
    for (const control of controls) control.disabled=false;
  }
}

function bindControls() {
  for (const button of byId('service-groups-panel').querySelectorAll('[data-sg-view]')) {
    button.onclick=()=>setView(button.dataset.sgView);
  }
  byId('sg-new').onclick=()=>view==='groups' ? openGroup() : openMember();
  byId('sg-find-member').oninput=renderMembers;
  byId('sg-find-roster').oninput=renderRoster;
  byId('sg-move-cancel').onclick=()=>selectMove(null);
  byId('service-groups-panel').addEventListener('keydown',event=>{
    if (event.key==='Escape' && movingGroup) {
      const handle=byId('sg-groups').querySelector('[data-moving] .sg-move-handle');
      selectMove(null);
      handle?.focus();
    }
  });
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
  memberForm.onsubmit=event=>{
    event.preventDefault();
    change(memberForm,'saveMember',editingMember,Object.fromEntries(new FormData(memberForm)));
  };
  groupForm.querySelector('.sg-delete').onclick=()=>{
    if (confirm('Eliminare il gruppo «'+editingGroup.name+'»?')) change(groupForm,'deleteGroup',editingGroup);
  };
  memberForm.querySelector('.sg-delete').onclick=()=>{
    if (confirm('Eliminare «'+fullName(editingMember)+'» dall’anagrafica e da tutti i suoi gruppi?')) change(memberForm,'deleteMember',editingMember);
  };
}

export async function loadServiceGroups(message='') {
  if (loading) return;
  const status=byId('sg-status');
  loading=true;
  status.textContent='Caricamento…';
  try {
    const result=await jsonApi(endpoint);
    members=result.members.sort((a,b)=>sortText(a.lastName,b.lastName)||sortText(a.firstName,b.firstName));
    const ranks=new Map(preferredOrder.map((id,index)=>[id,index]));
    groups=result.groups.sort((a,b)=>(ranks.get(a.id) ?? Infinity)-(ranks.get(b.id) ?? Infinity)||sortText(a.name,b.name));
    if (!ready) bindControls();
    ready=true;
    renderGroups();
    renderMembers();
    setView(view);
    byId('sg-new').disabled=false;
    status.textContent=message;
  } catch (error) { status.textContent=error.message; }
  finally { loading=false; }
}
