// Shared by every native dialog, including those opened before the agenda loads.
// Drafts are recorded after a form has been populated, so existing values
// and changes that have been reverted do not prevent a light dismiss.
const dialogForms = new WeakMap();
const warningTimers = new WeakMap();
const formSnapshot = form => JSON.stringify([...new FormData(form)]);

export function markDialogFormClean(form, snapshot=()=>formSnapshot(form), baseline=snapshot()) {
  dialogForms.set(form,{snapshot,baseline});
}

function hasDirtyForm(dialog) {
  return [...dialog.querySelectorAll('form')].some(form=>{
    const tracked=dialogForms.get(form);
    return tracked && !form.closest('[hidden]') && tracked.snapshot()!==tracked.baseline;
  });
}

function warnAboutDraft(dialog) {
  let warning=dialog.querySelector(':scope > .dialog-dismiss-message');
  if (!warning) {
    warning=document.createElement('p');
    warning.className='dialog-dismiss-message';
    warning.setAttribute('role','status');
    dialog.append(warning);
  }
  clearTimeout(warningTimers.get(dialog));
  warning.textContent='Salva o annulla le modifiche prima di chiudere.';
  warning.hidden=false;
  warningTimers.set(dialog,setTimeout(()=>{warning.hidden=true;},3000));
}

const backdropDialog=event=>{
  const target=event.target;
  if (!(target instanceof Element)) return null;
  const dialog=target.closest('dialog:modal');
  if (!dialog) return null;
  // The mobile event sheet uses a transparent full-viewport dialog around its form.
  if (dialog.id==='editor') {
    if (target.closest('#event-navigation')) return null;
  } else if (target!==dialog) return null;
  const bounds=(dialog.id==='editor' ? dialog.querySelector('#event-form') : dialog).getBoundingClientRect();
  return event.clientX<bounds.left || event.clientX>bounds.right ||
    event.clientY<bounds.top || event.clientY>bounds.bottom ? dialog : null;
};

function initDialogDismiss() {
  let pressed=null;
  document.addEventListener('pointerdown',event=>{
    const dialog=event.isPrimary && event.button===0 ? backdropDialog(event) : null;
    pressed=dialog ? {dialog,x:event.clientX,y:event.clientY} : null;
  },true);
  document.addEventListener('pointercancel',()=>{pressed=null;},true);
  document.addEventListener('click',event=>{
    const start=pressed;
    pressed=null;
    const dialog=backdropDialog(event);
    if (!start || start.dialog!==dialog || Math.hypot(event.clientX-start.x,event.clientY-start.y)>12) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (typeof dialog.requestClose==='function') dialog.requestClose();
    else if (dialog.dispatchEvent(new Event('cancel',{cancelable:true}))) dialog.close();
  },true);
  document.addEventListener('cancel',event=>{
    const dialog=event.target;
    if (!(dialog instanceof HTMLDialogElement) || !hasDirtyForm(dialog)) return;
    event.preventDefault();
    warnAboutDraft(dialog);
  },true);
  document.addEventListener('close',event=>{
    const dialog=event.target;
    if (!(dialog instanceof HTMLDialogElement) || dialog.open) return;
    clearTimeout(warningTimers.get(dialog));
    dialog.querySelector(':scope > .dialog-dismiss-message')?.remove();
  },true);
}

let initialized=false;
export function initDialogScrollLock(){
 if(initialized)return;
 initialized=true;
 const start=()=>{
  initDialogDismiss();
  let saved=null,touch=null;
  const bodyProps=['position','top','left','width','overflow','padding-right'];
  const htmlProps=['overflow','overscroll-behavior','scroll-behavior'];
  const capture=(element,props)=>props.map(name=>[name,element.style.getPropertyValue(name),element.style.getPropertyPriority(name)]);
  const restore=(element,values)=>values.forEach(([name,value,priority])=>value?element.style.setProperty(name,value,priority):element.style.removeProperty(name));
  function sync(){
   const open=document.querySelector('dialog:modal');
   if(open&&!saved){
    const body=document.body,html=document.documentElement;
    const gap=Math.max(0,window.innerWidth-html.clientWidth);
    const padding=parseFloat(window.getComputedStyle(body).paddingRight)||0;
    saved={x:window.scrollX,y:window.scrollY,body:capture(body,bodyProps),html:capture(html,htmlProps)};
    body.style.position='fixed';body.style.top=-saved.y+'px';body.style.left=-saved.x+'px';body.style.width='100%';body.style.overflow='hidden';
    if(gap)body.style.paddingRight=padding+gap+'px';
    html.style.overflow='hidden';html.style.overscrollBehavior='none';
   }else if(!open&&saved){
    const previous=saved;saved=null;touch=null;
    restore(document.body,previous.body);restore(document.documentElement,previous.html);
    // Avoid smooth scrolling when returning to the page's original position.
    document.documentElement.style.scrollBehavior='auto';
    window.scrollTo(previous.x,previous.y);
    const behavior=previous.html.find(([name])=>name==='scroll-behavior');
    restore(document.documentElement,[behavior]);
   }
  }
  const observer=new MutationObserver(records=>{
   if(records.some(record=>record.type==='attributes'||[...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1&&(node.matches('dialog')||node.querySelector('dialog')))))sync();
  });
  observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open'],childList:true});
  document.addEventListener('close',()=>queueMicrotask(sync),true);
  document.addEventListener('touchstart',event=>{
   touch=saved&&event.touches.length===1?{x:event.touches[0].clientX,y:event.touches[0].clientY}:null;
  },{passive:true,capture:true});
  document.addEventListener('touchcancel',()=>{touch=null;},{passive:true,capture:true});
  document.addEventListener('touchend',()=>{touch=null;},{passive:true});
  document.addEventListener('touchmove',event=>{
   if(!saved||!touch||event.touches.length!==1)return;
   const point=event.touches[0],dx=point.clientX-touch.x,dy=point.clientY-touch.y;
   touch={x:point.clientX,y:point.clientY};
   const target=event.target.nodeType===1?event.target:event.target.parentElement;
   const dialog=target.closest('dialog:modal');
   if(!dialog){if(event.cancelable)event.preventDefault();return;}
   // Horizontal gestures remain available for event and calendar navigation.
   if(Math.abs(dx)>Math.abs(dy)*1.2||!dy)return;
   for(let node=target;node;node=node.parentElement){
    const style=window.getComputedStyle(node);
    if(/auto|scroll/.test(style.overflowY)&&node.scrollHeight>node.clientHeight+1){
     const canScroll=dy>0?node.scrollTop>0:node.scrollTop+node.clientHeight<node.scrollHeight-1;
     if(canScroll)return;
    }
    if(node===dialog)break;
   }
   if(event.cancelable)event.preventDefault();
  },{passive:false,capture:true});
  sync();
 };
 if(document.body)start();else document.addEventListener('DOMContentLoaded',start,{once:true});
}
