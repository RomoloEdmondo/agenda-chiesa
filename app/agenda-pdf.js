import {serviceRolePaths} from './service-role-icons.js';

// PDF with selectable text and standard Helvetica fonts.
const extended = '€\u0000‚ƒ„…†‡ˆ‰Š‹Œ\u0000Ž\u0000\u0000‘’“”•–—˜™š›œ\u0000žŸ';
function pdfString(text) {
  return Array.from(text.normalize('NFC'),char=>{
    const cp = char.codePointAt(0);
    if (cp>=32 && cp<127) return /[\\()]/.test(char) ? '\\'+char : char;
    const index = extended.indexOf(char);
    const byte = cp>=160 && cp<=255 ? cp : index>=0 ? 128+index : 63;
    return '\\'+byte.toString(8).padStart(3,'0');
  }).join('');
}

const logo = new Image();
logo.src = new URL('./logo-ruchheim.webp',import.meta.url).href;

export function pdfLogoReady() {
  return logo.complete && logo.naturalWidth ? null : logo.decode();
}

export function agendaPdf(title,events,{single=false}={}) {
  const logoCanvas = pdfLogoCanvas();
  const pages = [];
  const measure = document.createElement('canvas').getContext('2d');
  const text = (x,y,value,size=11,bold=false,color='0.13 0.21 0.28') =>
    color+' rg BT /F'+(bold?2:1)+' '+size+' Tf '+x+' '+y+' Td ('+pdfString(value)+') Tj ET\n';
  const lines=(value,width,size,bold)=>wrapPdfText(measure,value,width,size,bold);
  const pageWidth=595,pageHeight=842,margin=36,contentWidth=523;
  const titleLines=lines(title,422,18,true);
  const headerBottom=766-Math.max(0,titleLines.length-1)*21;
  const contentTop=headerBottom-16;
  let stream='',y=0;
  function page() {
    if (stream) pages.push(stream);
    stream='1 1 1 rg 0 '+headerBottom+' 595 '+(pageHeight-headerBottom)+' re f\n'+
      '0.85 0.89 0.94 RG 0.5 w 36 '+headerBottom+' m 559 '+headerBottom+' l S\n'+
      'q 48 0 0 '+Math.round(48*logoCanvas.height/logoCanvas.width)+' 511 782 cm /Logo Do Q\n'+
      text(margin,817,'AGENDA RUCHHEIM',8,true,'0.25 0.38 0.50')+
      titleLines.map((part,index)=>text(margin,790-index*21,part,18,true,'0.12 0.24 0.36')).join('')+
      text(margin,22,'Christliche Gemeinde Ruchheim',8,false,'0.40 0.47 0.55')+
      text(542,22,String(pages.length+1),8,false,'0.40 0.47 0.55');
    y=contentTop;
  }
  function eventBlock(event) {
    let commands='',offset=0;
    function row(value,x,width,size=9.5,bold=false,color='0.20 0.28 0.36') {
      const parts=lines(String(value),width,size,bold);
      for(const part of parts) {
        commands+=text(x,-offset,part,size,bold,color);
        offset+=size+3;
      }
    }
    row(event.title,margin+10,contentWidth-20,13,true,'0.12 0.27 0.40');
    offset+=2;
    const summary=event.fields.filter(([key,value])=>['Tipo evento','Data','Orario'].includes(key)&&value?.trim())
      .map(([,value])=>value).join('  ·  ');
    if(summary) row(summary,margin+10,contentWidth-20,9,false,'0.35 0.45 0.55');
    offset+=5;
    for(const [label,value] of event.fields) {
      if(['Tipo evento','Data','Orario'].includes(label)) continue;
      const keepEmpty=!single && ['Guida/Conduzione','Relatore'].includes(label);
      if(!value?.trim()&&!keepEmpty) continue;
      const wide=['Descrizione','Materiali e link','File','Checklist'].includes(label);
      const displayLabel=label==='Guida/Conduzione'?'Conduzione':label;
      if(wide) {
        offset+=3;
        row(displayLabel,margin+10,contentWidth-20,8,true,'0.39 0.48 0.57');
        row(value || 'Da definire',margin+10,contentWidth-20,9.5);
      } else {
        commands+=text(margin+10,-offset,displayLabel,8.5,true,'0.39 0.48 0.57');
        row(value || 'Da definire',margin+123,contentWidth-133,9.5);
      }
    }
    offset+=9;
    // Every event is laid out before pagination and drawn as one indivisible block.
    const decoration='0.83 0.88 0.93 RG 0.5 w '+margin+' '+(-offset)+' m '+(pageWidth-margin)+' '+(-offset)+' l S\n'+
      '0.31 0.48 0.63 RG 2 w '+margin+' 9 m '+margin+' -9 l S\n';
    return {commands:decoration+commands,height:offset+14};
  }
  page();
  if(!events.length) stream+=text(margin,y,'Nessun appuntamento con i filtri selezionati.',10);
  for(const event of events) {
    const block=eventBlock(event);
    const available=contentTop-48;
    const scale=Math.min(1,available/block.height);
    const height=block.height*scale;
    if(y-height<48) page();
    // Exceptionally long events shrink together, preserving all text on one page.
    stream+='q 1 0 0 1 '+margin+' '+y+' cm '+scale+' 0 0 '+scale+' '+(-margin*scale)+' 0 cm\n'+block.commands+'Q\n';
    y-=height;
  }
  pages.push(stream);
  return vectorPdf(pages,logoCanvas);
}

function pdfLogoCanvas() {
  const logoCanvas = document.createElement('canvas');
  logoCanvas.width = 300;
  logoCanvas.height = Math.round(300*logo.naturalHeight/logo.naturalWidth);
  const logoContext = logoCanvas.getContext('2d');
  logoContext.fillStyle = '#fff';
  logoContext.fillRect(0,0,logoCanvas.width,logoCanvas.height);
  logoContext.drawImage(logo,0,0,logoCanvas.width,logoCanvas.height);
  return logoCanvas;
}

function vectorPdf(pages,logoCanvas) {
  const logoData = Array.from(atob(logoCanvas.toDataURL('image/jpeg',.92).split(',')[1]),
    char=>char.charCodeAt(0).toString(16).padStart(2,'0')).join('')+'>';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(6+i*2)+' 0 R').join(' ')+'] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  ];
  objects.push('<< /Type /XObject /Subtype /Image /Width '+logoCanvas.width+' /Height '+logoCanvas.height+
    ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length '+logoData.length+
    ' >>\nstream\n'+logoData+'\nendstream');
  for (const [i,content] of pages.entries()) {
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R >> >> /Contents '+(7+i*2)+' 0 R >>');
    objects.push('<< /Length '+content.length+' >>\nstream\n'+content+'endstream');
  }
  let output='%PDF-1.4\n';
  const offsets=[];
  for (const [i,object] of objects.entries()) {
    offsets.push(output.length);
    output+=(i+1)+' 0 obj\n'+object+'\nendobj\n';
  }
  const start=output.length;
  output+='xref\n0 '+(offsets.length+1)+'\n0000000000 65535 f \n'+
    offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size '+(offsets.length+1)+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
  return new Blob([output],{type:'application/pdf'});
}

function wrapPdfText(measure,value,width,size,bold) {
    measure.font = (bold?'bold ':'')+size+'px Arial';
    return value.split(/\r?\n/).flatMap(paragraph=>{
      const output=[];
      let line='';
      for (const word of paragraph.trim().split(/\s+/)) {
        const next = line ? line+' '+word : word;
        if (measure.measureText(next).width <= width) { line=next; continue; }
        if (line) output.push(line);
        line='';
        for (const char of word) {
          if (measure.measureText(line+char).width > width) { output.push(line); line=''; }
          line+=char;
        }
      }
      return [...output,line];
    });
  }

const paper={width:595,height:842,margin:30,top:132};
const printColors={ink:'#173654',label:'#506478',names:'#3b5066',date:'#f3f6f9',soft:'#eef4fa',card:'#fcfdff',line:'#dbe5ef',white:'#ffffff'};
const printRoles=[['responsible','Conduzione'],['speaker','Relatore']];
const programVerses=[
  ['1 Pietro 4:11','Se uno parla, lo faccia come si annunciano gli oracoli di Dio; se uno compie un servizio, lo faccia come si compie un servizio mediante la forza che Dio fornisce, affinché in ogni cosa sia glorificato Dio per mezzo di Gesù Cristo, al quale appartengono la gloria e la potenza nei secoli dei secoli. Amen.'],
  ['1 Timoteo 4:16',"Bada a te stesso e all'insegnamento; persevera in queste cose perché, facendo così, salverai te stesso e quelli che ti ascoltano."],
  ['2 Corinzi 4:5','Noi infatti non predichiamo noi stessi, ma Cristo Gesù quale Signore, e quanto a noi ci dichiariamo vostri servi per amore di Gesù.']
];
const exportDayFormat = new Intl.DateTimeFormat('it-IT',{
  day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Europe/Berlin'
});

function programFooter(measure) {
  const [reference,verse]=programVerses[Math.floor(Math.random()*programVerses.length)];
  const lines=wrapPdfText(measure,'«'+verse+'»',paper.width-164,9.5,false);
  const height=lines.length*11+27;
  return {reference,lines,height,top:805-height,date:exportDayFormat.format()};
}
const number=value=>String(Math.round(value*1000)/1000);
const pdfColor=hex=>hex.slice(1).match(/../g).map(channel=>number(parseInt(channel,16)/255)).join(' ');
const action=(op,...args)=>({op,args});

function brighterEventAccent(color) {
  // Raise brightness evenly so the accent stays in the event type’s hue.
  const channels=color.slice(1).match(/../g).map(channel=>parseInt(channel,16));
  const gain=Math.min(1.38,255/Math.max(...channels));
  return '#'+channels.map(channel=>Math.round(channel*gain).toString(16).padStart(2,'0')).join('');
}

function programPalette(months) {
  const probe=document.createElement('span');
  probe.hidden=true;
  document.body.append(probe);
  const colors=new Map();
  try {
    for(const {events} of months)for(const {color} of events){
      if(colors.has(color))continue;
      probe.dataset.color=color;
      const style=getComputedStyle(probe);
      const ink=style.getPropertyValue('--tag-ink').trim()||'#354650';
      colors.set(color,brighterEventAccent(ink));
    }
  } finally { probe.remove(); }
  return colors;
}

const table={date:102,event:185,name:124,header:26};
const textWidth=(measure,value,size,bold)=>{
  measure.font=(bold?'bold ':'')+size+'px Arial';
  return measure.measureText(value).width;
};

function programPages(months,measure,bottom) {
  const available=bottom-paper.top;
  const pages=[];
  for(const month of months){
    const cards=month.events.map(event=>{
      const title=wrapPdfText(measure,event.title+(event.cancelled?' (Annullato)':''),table.event-21,11.5,false);
      const dates=[event.date,event.end].filter(Boolean);
      const hours=event.time?wrapPdfText(measure,event.time,table.date-12,7.5,false):[];
      const names=printRoles.map(([key])=>{
        const value=event[key]?.replace(/\s+/g,' ').trim()||'';
        const wide=textWidth(measure,value,10,false);
        const size=Math.max(8.5,Math.min(10,wide?10*(table.name-22)/wide:10));
        const measured=textWidth(measure,value,size,false);
        return {value,size,stretch:Math.min(1,measured?(table.name-22)/measured:1)};
      });
      const height=Math.max(32,title.length*14+12,(dates.length+hours.length)*10+10);
      return {...event,title,dates,hours,names,height};
    });
    let page={label:month.label,placements:[]};
    pages.push(page);
    let y=paper.top;
    for(const card of cards){
      const scale=Math.min(1,available/card.height);
      const height=card.height*scale;
      if(y+height>bottom && page.placements.length){
        page={label:month.label,placements:[]};
        pages.push(page);
        y=paper.top;
      }
      page.placements.push({card,y,scale});
      y+=height;
    }
  }
  return pages;
}

function programArtwork(page,index,total,colors,measure,footer) {
  const out=[];
  const {ink,label,soft,names,date:dateBackground,card:surface,line,white}=printColors;
  const {width,height,margin}=paper;
  const add=(...args)=>out.push(action(...args));
  const tableWidth=width-2*margin;
  const titleX=margin+table.date;
  const roleX=titleX+table.event;
  const dateCenter=margin+table.date/2;
  const headY=paper.top-table.header;
  const centered=(x,y,value,size,bold,color)=>add('text',x-textWidth(measure,value,size,bold)/2,y,value,size,bold,color);
  add('box',0,0,width,height,white);
  add('rounded',margin,23,tableWidth,71,7,soft,line);
  add('text',margin+14,42,'AGENDA RUCHHEIM',8,true,label);
  add('text',margin+14,65,'Programma servizi',22,true,ink);
  add('text',margin+14,83,page.label,14,true,'#24577c');
  add('rounded',width-margin-63,30,55,48,5,white);
  add('logo',width-margin-57,39,43);
  add('rounded',margin+36,footer.top,tableWidth-72,footer.height,8,'#f5f8fc',line);
  add('box',width/2-12,footer.top+6,24,.7,'#8cabc5');
  footer.lines.forEach((value,i)=>centered(width/2,footer.top+18+i*11,value,9.5,false,ink));
  centered(width/2,footer.top+footer.height-7,footer.reference,8,true,'#24577c');
  add('box',margin,814,tableWidth,.7,line);
  add('text',margin,829,'Christliche Gemeinde Ruchheim',8,false,label);
  centered(width/2,829,'Esportato il '+footer.date,8,false,label);
  add('text',width-margin-24,829,(index+1)+' / '+total,8,true,label);

  add('box',margin,headY,tableWidth,table.header,ink);
  centered(dateCenter,headY+16,'Data e orario',9,true,white);
  add('text',titleX+10,headY+16,'Evento',9,true,white);
  for(const [index,[key,role]] of printRoles.entries()){
    const x=roleX+index*table.name+11;
    add('icon',x,headY+8,9,key,white);
    add('text',x+14,headY+16,role,9,true,white);
  }

  let bottom=paper.top;
  for(const [index,{card,y,scale}] of page.placements.entries()){
    const accent=colors.get(card.color);
    const rowHeight=card.height*scale;
    bottom=y+rowHeight;
    const text=(x,top,value,size,bold,color,stretch,stroke)=>add('text',x,y+top*scale,value,size*scale,bold,color,stretch,stroke);
    add('box',margin,y,tableWidth,rowHeight,index%2?surface:white);
    add('box',margin,y,table.date,rowHeight,dateBackground);
    add('box',margin,y,3,rowHeight,accent);
    const dateTop=(card.height-(card.dates.length+card.hours.length)*10)/2+8;
    card.dates.forEach((value,i)=>{
      const size=Math.min(9,9*(table.date-10)/textWidth(measure,value,9,true));
      centered(dateCenter,y+(dateTop+i*10)*scale,value,size*scale,true,ink);
    });
    card.hours.forEach((value,i)=>centered(dateCenter,y+(dateTop+(card.dates.length+i)*10)*scale,value,7.5*scale,false,label));
    const titleTop=(card.height-card.title.length*14)/2+11;
    card.title.forEach((value,i)=>text(titleX+10,titleTop+i*14,value,11.5,false,ink,1,.28*scale));
    for(const [index,name] of card.names.entries()){
      if(name.value)text(roleX+index*table.name+11,card.height/2+name.size*.34,name.value,name.size,false,names,name.stretch);
    }
  }
  for(const {card,y,scale} of page.placements){
    add('box',margin,y+card.height*scale-.6,tableWidth,.6,line);
  }
  for(const x of [margin,titleX,roleX,roleX+table.name,width-margin-.5]){
    add('box',x,paper.top,.5,bottom-paper.top,line);
  }
  return out;
}

function roundedOutline(x,y,w,h,r) {
  const right=x+w,bottom=y+h,k=r*.552285;
  return [
    ['M',x+r,y],['L',right-r,y],['C',right-r+k,y,right,y+r-k,right,y+r],
    ['L',right,bottom-r],['C',right,bottom-r+k,right-r+k,bottom,right-r,bottom],
    ['L',x+r,bottom],['C',x+r-k,bottom,x,bottom-r+k,x,bottom-r],
    ['L',x,y+r],['C',x,y+r-k,x+r-k,y,x+r,y],['Z']
  ];
}

const pdfPath=(commands,convert)=>commands.map(([command,...coordinates])=>
  coordinates.map(convert).join(' ')+' '+({M:'m',L:'l',C:'c',Z:'h'}[command])).join('\n');
const canvasPath=(ctx,commands,convert)=>commands.forEach(([command,...coordinates])=>{
  ctx[({M:'moveTo',L:'lineTo',C:'bezierCurveTo',Z:'closePath'}[command])](...coordinates.map(convert));
});

function programVector(artwork) {
  const flip=y=>number(paper.height-y);
  return artwork.map(({op,args})=>{
    if(op==='box'){
      const [x,y,w,h,color]=args;
      return pdfColor(color)+' rg '+[x,paper.height-y-h,w,h].map(number).join(' ')+' re f\n';
    }
    if(op==='rounded'){
      const [x,y,w,h,r,color,border]=args;
      const path=pdfPath(roundedOutline(x,y,w,h,r),(value,i)=>i%2?flip(value):number(value));
      return 'q '+pdfColor(color)+' rg '+(border?pdfColor(border)+' RG .65 w ':'')+
        path+'\n'+(border?'B':'f')+' Q\n';
    }
    if(op==='text'){
      const [x,y,value,size,bold,color,stretch=1,stroke=0]=args;
      const weight=stroke?'q '+pdfColor(color)+' RG '+number(stroke)+' w ':'';
      return weight+pdfColor(color)+' rg BT /F'+(bold?2:1)+' '+number(size)+' Tf '+number(stretch*100)+' Tz '+
        (stroke?'2 Tr ':'')+number(x)+' '+flip(y)+' Td ('+pdfString(value)+') Tj ET'+(stroke?' Q':'')+'\n';
    }
    if(op==='logo'){
      const [x,y,w]=args,h=w*logo.naturalHeight/logo.naturalWidth;
      return 'q '+number(w)+' 0 0 '+number(h)+' '+number(x)+' '+flip(y+h)+' cm /Logo Do Q\n';
    }
    const [x,y,size,key,color]=args;
    const path=pdfPath(serviceRolePaths[key],(point,index)=>
      index%2?flip(y+point*size/24):number(x+point*size/24));
    return 'q '+pdfColor(color)+' RG .7 w 1 J 1 j\n'+path+'\nS Q\n';
  }).join('');
}

function programPng(artwork) {
  const canvas=document.createElement('canvas'), scale=300/72;
  canvas.width=Math.round(paper.width*scale);
  canvas.height=Math.round(paper.height*scale);
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Immagine non disponibile in questo browser.');
  ctx.scale(scale,scale);
  for(const {op,args} of artwork){
    if(op==='box'){
      const [x,y,w,h,color]=args;
      ctx.fillStyle=color;
      ctx.fillRect(x,y,w,h);
    } else if(op==='rounded'){
      const [x,y,w,h,r,color,border]=args;
      ctx.beginPath();
      canvasPath(ctx,roundedOutline(x,y,w,h,r),value=>value);
      ctx.fillStyle=color;
      ctx.fill();
      if(border){
        ctx.strokeStyle=border;
        ctx.lineWidth=.65;
        ctx.stroke();
      }
    } else if(op==='text'){
      const [x,y,value,size,bold,color,stretch=1,stroke=0]=args;
      ctx.fillStyle=color;
      ctx.font=(bold?'bold ':'')+size+'px Arial';
      if(stroke){
        ctx.strokeStyle=color;
        ctx.lineWidth=stroke;
        ctx.strokeText(value,x,y);
      }
      if(stretch<1){
        ctx.save();
        ctx.translate(x,y);
        ctx.scale(stretch,1);
        ctx.fillText(value,0,0);
        ctx.restore();
      } else ctx.fillText(value,x,y);
    } else if(op==='logo'){
      const [x,y,w]=args;
      ctx.drawImage(logo,x,y,w,w*logo.naturalHeight/logo.naturalWidth);
    } else {
      const [x,y,size,key,color]=args;
      ctx.beginPath();
      canvasPath(ctx,serviceRolePaths[key],(point,index)=>(index%2?y:x)+point*size/24);
      ctx.strokeStyle=color;
      ctx.lineWidth=.7;
      ctx.lineCap=ctx.lineJoin='round';
      ctx.stroke();
    }
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Esportazione immagine non riuscita.')),'image/png'));
}

export async function exportServiceProgram(months,{png=false}={}) {
  await pdfLogoReady();
  const measure=document.createElement('canvas').getContext('2d');
  const footer=programFooter(measure);
  const pages=programPages(months,measure,footer.top-12);
  const colors=programPalette(months);
  const artwork=pages.map((page,index)=>programArtwork(page,index,pages.length,colors,measure,footer));
  if(!png)return vectorPdf(artwork.map(programVector),pdfLogoCanvas());
  const images=[];
  for(const page of artwork)images.push(await programPng(page));
  return images;
}
