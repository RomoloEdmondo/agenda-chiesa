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

export function agendaPdf(title,events,{single=false,monthly,compact,period}={}) {
  const logoCanvas = document.createElement('canvas');
  logoCanvas.width = 300;
  logoCanvas.height = Math.round(300*logo.naturalHeight/logo.naturalWidth);
  const logoContext = logoCanvas.getContext('2d');
  logoContext.fillStyle = '#fff';
  logoContext.fillRect(0,0,logoCanvas.width,logoCanvas.height);
  logoContext.drawImage(logo,0,0,logoCanvas.width,logoCanvas.height);
  const logoData = Array.from(atob(logoCanvas.toDataURL('image/jpeg',.92).split(',')[1]),
    char=>char.charCodeAt(0).toString(16).padStart(2,'0')).join('')+'>';
  const pages = [];
  const measure = document.createElement('canvas').getContext('2d');
  const text = (x,y,value,size=11,bold=false,color='0.13 0.21 0.28') =>
    color+' rg BT /F'+(bold?2:1)+' '+size+' Tf '+x+' '+y+' Td ('+pdfString(value)+') Tj ET\n';
  function lines(value,width,size,bold) {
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
    offset+=monthly ? 4 : 9;
    // Every event is laid out before pagination and drawn as one indivisible block.
    const decoration='0.83 0.88 0.93 RG 0.5 w '+margin+' '+(-offset)+' m '+(pageWidth-margin)+' '+(-offset)+' l S\n'+
      '0.31 0.48 0.63 RG 2 w '+margin+' 9 m '+margin+' -9 l S\n';
    return {commands:decoration+commands,height:offset+14};
  }
  if (compact) {
    const left=22, right=573, tableTop=693, bodyTop=667, bottom=49;
    const divider=188, dateX=left+13, titleX=divider+13;
    const dateWidth=divider-dateX-9, titleWidth=right-titleX-9;
    const navy='0.09 0.20 0.33';
    const white='1 1 1';
    const border='0.79 0.85 0.91';
    const fill=(x,y,w,h,color)=>color+' rg '+x+' '+y+' '+w+' '+h+' re f\n';
    const rule=(x1,y1,x2,y2,color,width=.45)=>color+' RG '+width+' w '+x1+' '+y1+' m '+x2+' '+y2+' l S\n';
    const calendar=(x,y,color)=>'q '+color+' RG 1 w 1 0 0 1 '+x+' '+y+' cm '+
      '1 1 12 10 re S 1 8 m 13 8 l 4 9 m 4 13 l 10 9 m 10 13 l S Q\n';
    const logoHeight=Math.round(32*logoCanvas.height/logoCanvas.width);
    const timeSize=size=>Math.max(8,size-1);
    const layoutRows = size => compact.map(({date,time,title,year})=>{
      const dateLines=lines(date,dateWidth,size,true);
      const timeLines=time ? lines(time,dateWidth,timeSize(size),false) : [];
      const titleLines=lines(title,titleWidth,size,true);
      measure.font='bold '+size+'px Arial';
      const dateLength=measure.measureText(dateLines[0]).width;
      measure.font=timeSize(size)+'px Arial';
      const inline=timeLines.length===1 && dateLines.length===1 &&
        dateLength+9+measure.measureText(timeLines[0]).width<=dateWidth;
      return {
        dateLines,timeLines,titleLines,year,
        timeRow:inline ? 0 : dateLines.length,
        timeX:inline ? dateX+dateLength+9 : dateX,
        lineCount:Math.max(titleLines.length,dateLines.length+(inline ? 0 : timeLines.length))
      };
    });
    let size=11;
    let rows=layoutRows(size);
    const lineHeight=()=>size+2;
    const rowHeight=row=>row.lineCount*lineHeight()+4;
    while (size>8.5 && rows.reduce((total,row)=>total+rowHeight(row),0)>bodyTop-bottom) {
      size-=.5;
      rows=layoutRows(size);
    }
    function tablePage() {
      if (stream) {
        pages.push(stream+rule(left,y,right,y,border));
      }
      stream=fill(0,727,pageWidth,115,'0.93 0.96 0.99')+
        '0.84 0.90 0.96 rg 0 842 m 595 842 l 595 795 l 420 815 382 746 241 776 c 122 803 83 758 0 791 c h f\n'+
        '0.73 0.83 0.92 rg 595 821 m 545 846 430 792 337 791 c 431 766 501 813 595 804 c h f\n'+
        'q 32 0 0 '+logoHeight+' 30 '+(802-logoHeight/2)+' cm /Logo Do Q\n'+
        text(72,805,'Chiesa Evangelica',15,true,navy)+
        text(73,791,'R U C H H E I M',8,true,'0.26 0.42 0.58')+
        text(30,754,title,26,true,navy)+
        calendar(31,730,'0.19 0.36 0.53')+
        text(51,732,'Periodo: '+period,11,false,navy)+
        fill(0,0,pageWidth,35,'0.91 0.95 0.98')+
        text(26,13,'Chiesa Evangelica Ruchheim',9,true,navy)+
        text(530,13,'Pagina '+(pages.length+1),8,false,'0.29 0.42 0.55')+
        '0.14 0.29 0.45 rg '+left+' '+bodyTop+' m '+left+' '+(tableTop-9)+' l '+
        left+' '+tableTop+' '+(left+5)+' '+tableTop+' '+(left+9)+' '+tableTop+' c '+
        (right-9)+' '+tableTop+' l '+(right-5)+' '+tableTop+' '+right+' '+tableTop+' '+right+' '+(tableTop-9)+' c '+
        right+' '+bodyTop+' l h f\n'+
        calendar(dateX,674,white)+text(dateX+20,676,'Data',10,true,white);
      y=bodyTop;
    }
    tablePage();
    for (const [index,row] of rows.entries()) {
      if (y-rowHeight(row)<bottom && y<bodyTop) tablePage();
      const {lineCount}=row;
      const newYear=index>0 && rows[index-1].year!==row.year;
      for (let first=0; first<lineCount;) {
        const capacity=Math.floor((y-bottom-4)/lineHeight());
        if (capacity<1) { tablePage(); continue; }
        const count=Math.min(capacity,lineCount-first);
        const height=count*lineHeight()+4;
        const rowBottom=y-height;
        stream+=fill(left,rowBottom,right-left,height,index%2 ? '0.90 0.94 0.98' : '0.98 0.99 1')+
          [left,divider,right].map(x=>rule(x,rowBottom,x,y,border)).join('');
        if (newYear && first===0) stream+=rule(left,y,right,y,'0.30 0.43 0.57',1.45);
        for (let offset=0; offset<count; offset++) {
          const line=first+offset;
          const baseline=y-size-2-offset*lineHeight();
          const date=row.dateLines[line], time=row.timeLines[line-row.timeRow], title=row.titleLines[line];
          if (date) stream+=text(dateX,baseline,date,size,true,navy);
          if (time) stream+=text(row.timeX,baseline,time,timeSize(size),false,'0.30 0.39 0.49');
          if (title) stream+=text(titleX,baseline,title,size,true,navy);
        }
        y=rowBottom;
        first+=count;
      }
    }
    stream+=rule(left,y,right,y,border);
  } else if (monthly?.length) {
    for (const group of monthly) {
      page();
      stream += text(margin,y,group.label,12,true,'0.20 0.39 0.54');
      y -= 24;
      const blocks = group.events.map(eventBlock);
      const total = blocks.reduce((sum, block) => sum + block.height, 0);
      const scale = Math.min(1,(y-48)/Math.max(1,total));
      for (const block of blocks) {
        stream += 'q '+scale+' 0 0 '+scale+' '+(margin*(1-scale))+' '+y+' cm\n'+block.commands+'Q\n';
        y -= block.height*scale;
      }
    }
  } else {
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
  }
  pages.push(stream);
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
