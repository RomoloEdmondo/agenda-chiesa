import {annualFonts} from './annual-program-fonts.mjs';

// The original Agenda logo is embedded as a JPEG. The page artwork is vector.
const logo = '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';

const church = 'Chiesa Evangelica Ruchheim';
const palette = {
  navy:'102B50', blue:'1746A2', light:'E5F0FC', ink:'172B45',
  muted:'536579', divider:'CBD5E1', monthRule:'8EA6BF', wave:'ADD3F5', future:'D6E8FB', pending:'FFF1D6', pendingInk:'75490E', white:'FFFFFF'
};
const a4 = {width:595.28,height:841.89};
const left=31.18, right=a4.width-left, tableTop=718, bodyTop=692, bottom=49;
const bodyHeight=bodyTop-bottom;
const columns=[0,.18,.29,.80,1].map(fraction=>left+(right-left)*fraction);
const fullMonth = new Intl.DateTimeFormat('it-IT',{month:'long',timeZone:'UTC'});
const shortMonth = new Intl.DateTimeFormat('it-IT',{month:'short',timeZone:'UTC'});
const localDate = new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric'});
const point = value => String(Math.round(value*1000)/1000);
const hex = (value,width=4) => value.toString(16).padStart(width,'0');
const rgb = Object.fromEntries(Object.entries(palette).map(([key,color])=>
  [key,color.match(/../g).map(byte=>point(parseInt(byte,16)/255)).join(' ')]));
const dateObject = date => new Date(date+'T12:00:00Z');
const monthName = date => {
  const name=fullMonth.format(dateObject(date));
  return name[0].toLocaleUpperCase('it-IT')+name.slice(1);
};
const numericDate = date => date.slice(8,10)+'/'+date.slice(5,7)+'/'+date.slice(0,4);
const dayAndMonth = date => date.slice(8,10)+' '+shortMonth.format(dateObject(date)).replace(/\.$/,'');
const asHexStream = base64 => Array.from(atob(base64),char=>hex(char.charCodeAt(0),2)).join('')+'>';
const packedFonts = annualFonts.map(font=>({...font,data:asHexStream(font.data)}));
const logoData = asHexStream(logo);

function datesAndTimes(event) {
  const end=event.end||event.date;
  const multiDay=end!==event.date;
  const day=multiDay
    ? end.slice(0,7)===event.date.slice(0,7)
      ? event.date.slice(8,10)+'–'+end.slice(8,10)
      : dayAndMonth(event.date)+' – '+dayAndMonth(end)
    : String(Number(event.date.slice(8,10)));
  const start=event.time||'';
  const finish=event.endTime??event.churchtools?.endTime??'';
  return {day,time:start && finish ? start+(multiDay?' → ':'–')+finish : start || (finish?'Fine '+finish:'')};
}

function pdfFont(font) {
  const codes=new Map();
  const metrics = char => font.glyphs[char.codePointAt(0)]??font.glyphs[63];
  return {
    width(value,size) {
      return Array.from(value.normalize('NFC')).reduce((sum,char)=>sum+metrics(char)[1],0)*size/1000;
    },
    encode(value) {
      return Array.from(value.normalize('NFC'),char=>{
        if(!codes.has(char))codes.set(char,codes.size+1);
        return hex(codes.get(char));
      }).join('');
    },
    register(add) {
      const file=add(stream(font.data,'/Filter [/ASCIIHexDecode /FlateDecode] /Length1 '+font.length));
      const descriptor=add('<< /Type /FontDescriptor /FontName /'+font.name+' /Flags 32 /ItalicAngle 0'+
        ' /FontBBox ['+font.bbox.join(' ')+'] /Ascent '+font.ascent+' /Descent '+font.descent+
        ' /CapHeight '+font.capHeight+' /StemV '+font.stem+' /FontFile2 '+file+' 0 R >>');
      const chars=[...codes.keys()];
      const mapping=add(stream('0000'+chars.map(char=>hex(metrics(char)[0])).join('')+'>','/Filter /ASCIIHexDecode'));
      const descendant=add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /'+font.name+
        ' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor '+descriptor+
        ' 0 R /CIDToGIDMap '+mapping+' 0 R /DW 500'+
        (chars.length?' /W [1 ['+chars.map(char=>metrics(char)[1]).join(' ')+']]':'')+' >>');
      let cmap='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n'+
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n'+
        '/CMapName /AgendaUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
      for(let index=0;index<chars.length;index+=100){
        const part=chars.slice(index,index+100);
        cmap+=part.length+' beginbfchar\n'+part.map((char,offset)=>{
          const unicode=char.split('').map(unit=>hex(unit.charCodeAt(0))).join('');
          return '<'+hex(index+offset+1)+'> <'+unicode+'>';
        }).join('\n')+'\nendbfchar\n';
      }
      const toUnicode=add(stream(cmap+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend'));
      return add('<< /Type /Font /Subtype /Type0 /BaseFont /'+font.name+
        ' /Encoding /Identity-H /DescendantFonts ['+descendant+' 0 R] /ToUnicode '+toUnicode+' 0 R >>');
    }
  };
}

function stream(value,dictionary='') {
  return '<< /Length '+value.length+(dictionary?' '+dictionary:'')+' >>\nstream\n'+value+'\nendstream';
}

function wrap(value,maxWidth,size,font) {
  return value.split(/\r\n?|\n/).flatMap(paragraph=>{
    const lines=[];
    let line='';
    for(const word of paragraph.trim().split(/\s+/)){
      const next=line?line+' '+word:word;
      if(font.width(next,size)<=maxWidth){line=next;continue;}
      if(line)lines.push(line);
      line='';
      for(const char of word){
        if(line && font.width(line+char,size)>maxWidth){lines.push(line);line='';}
        line+=char;
      }
    }
    return [...lines,line];
  });
}

const pendingDateBadge={label:'Data da confermare',size:8,padding:5,height:11};

function layOut(events,mainYear,size,fonts) {
  const [regular,semibold,bold]=fonts;
  const leading=size+2.25;
  const timeSize=Math.max(9,size-1.5);
  const rows=events.map(event=>{
    const {day,time}=datesAndTimes(event);
    const month=event.date.slice(0,7);
    const year=month.slice(0,4);
    const monthLabel=monthName(event.date);
    const future=year>mainYear;
    const daySize=day.includes(' ')?10:size;
    const dayWidth=columns[2]-columns[1]-8;
    const days=bold.width(day,daySize)>dayWidth?day.replace(' – ',' –\n').split('\n'):[day];
    const times=time?wrap(time,columns[4]-columns[3]-14,timeSize,regular):[];
    const titleWidth=columns[3]-columns[2]-17;
    let title=wrap(event.title,titleWidth,size,semibold);
    let scale=100;
    const tentative=['Da verificare','Da confermare'].includes(event.status);
    const limit=Math.floor((bodyHeight-10)/leading)-(tentative?1:0);
    // Keep an exceptionally long unbroken record on one page at the same font size.
    if(title.length>limit){
      const collapsed=event.title.replace(/\s+/g,' ').trim();
      do {
        scale*=.85;
        title=wrap(collapsed,titleWidth*100/scale,size,semibold);
      } while(title.length>limit);
    }
    let badge;
    let eventLines=title.length;
    if(tentative){
      const {label,size:badgeSize,padding}=pendingDateBadge;
      const width=semibold.width(label,badgeSize)+2*padding;
      const afterTitle=semibold.width(title.at(-1),size)*scale/100+7;
      const inline=afterTitle+width<=titleWidth;
      badge={width,offset:inline?afterTitle:0,line:inline?title.length-1:title.length};
      if(!inline)eventLines++;
    }
    return {month,year,monthLabel,future,days,daySize,times,title,scale,badge,eventLines,
      lines:Math.max(days.length,times.length,eventLines)};
  });
  return {rows,leading,timeSize};
}

function paginated(events,mainYear,fonts) {
  let size=11.5;
  let {rows,leading,timeSize}=layOut(events,mainYear,size,fonts);
  const minPad=4,maxPad=8;
  const gap = (row,previous) => previous && row.year!==previous.year ? 7 : 0;
  const required = () => rows.reduce((height,row,index)=>height+row.lines*leading+minPad+gap(row,rows[index-1]),0);
  // Choose the most legible setting that can fit a single page.
  while(size>10 && required()>bodyHeight){
    size-=.5;
    ({rows,leading,timeSize}=layOut(events,mainYear,size,fonts));
  }
  if(required()>bodyHeight && size<11.5){
    size=11;
    ({rows,leading,timeSize}=layOut(events,mainYear,size,fonts));
  }
  const extra=rows.length?Math.max(0,bodyHeight-required())/rows.length:0;
  const pad=Math.min(maxPad,minPad+Math.floor(extra*1000)/1000);
  const pages=[[]];
  let page=pages[0],used=0;
  for(const row of rows){
    const height=row.lines*leading+pad;
    let space=gap(row,page.at(-1));
    if(page.length && used+space+height>bodyHeight){
      page=[];
      pages.push(page);
      used=0;
      space=0;
    }
    page.push({...row,height,space});
    used+=space+height;
  }
  return {pages,size,leading,timeSize};
}

const fill = (x,y,w,h,color) => rgb[color]+' rg '+[x,y,w,h].map(point).join(' ')+' re f\n';
const rule = (x1,y1,x2,y2,color,width=.45) =>
  rgb[color]+' RG '+width+' w '+[x1,y1].map(point).join(' ')+' m '+[x2,y2].map(point).join(' ')+' l S\n';

function roundedTable(top,bottom,x1=left,x2=right,radius=7) {
  const k=radius*.552285;
  const path=[
    [x1+radius,bottom,'m'],[x2-radius,bottom,'l'],
    [x2-radius+k,bottom,x2,bottom+radius-k,x2,bottom+radius,'c'],
    [x2,top-radius,'l'],[x2,top-radius+k,x2-radius+k,top,x2-radius,top,'c'],
    [x1+radius,top,'l'],[x1+radius-k,top,x1,top-radius+k,x1,top-radius,'c'],
    [x1,bottom+radius,'l'],[x1,bottom+radius-k,x1+radius-k,bottom,x1+radius,bottom,'c']
  ];
  return path.map(parts=>parts.slice(0,-1).map(point).join(' ')+' '+parts.at(-1)).join('\n')+'\nh\n';
}

function renderPage(rows,index,total,layout,fonts,{from,to,year,updatedAt}) {
  const {size,leading,timeSize}=layout;
  function text(value,x,y,options={}){
    const {weight=0,pt=size,color='ink',align='left',scale=100}=options;
    const width=fonts[weight].width(value,pt)*scale/100;
    const origin=x-(align==='right'?width:align==='center'?width/2:0);
    return rgb[color]+' rg BT /F'+(weight+1)+' '+pt+' Tf '+point(scale)+' Tz '+
      point(origin)+' '+point(y)+' Td <'+fonts[weight].encode(value)+'> Tj ET\n';
  }
  const brand={weight:2,pt:11,color:'navy'};
  const centerDay=(columns[1]+columns[2])/2;
  const timeX=columns[3]+9;
  const period='Periodo '+numericDate(from)+' – '+numericDate(to);
  let page=fill(0,0,a4.width,a4.height,'white')+
    rgb.light+' rg 270 785 m 380 798 446 865 584 832 c 543 828 423 789 270 785 c h f\n'+
    rgb.wave+' rg 354 792 m 431 800 520 866 595.28 833 c 595.28 808 l 523 845 432 786 354 792 c h f\n'+
    'q 46 0 0 32.73 '+point(left)+' 784 cm /Logo Do Q\n'+
    rule(left+52,785,left+52,814,'divider',.8)+
    text(church,left+61,797,brand)+
    text('Programma Chiesa',left,750,{weight:2,pt:32,color:'navy'})+
    text(year,right,750,{weight:2,pt:38,color:'blue',align:'right'})+
    text(period,left,731,{pt:9.5});
  const label={weight:2,pt:10.5,color:'white'};
  const header=fill(left,bodyTop,right-left,tableTop-bodyTop,'navy')+
    text('MESE',left+9,701,label)+text('GIORNO',centerDay,701,{...label,align:'center'})+
    text('EVENTO',columns[2]+9,701,label)+text('ORARIO',timeX,701,label);

  const sections=[[]];
  for(const row of rows){
    if(row.space)sections.push([]);
    sections.at(-1).push(row);
  }
  let y=bodyTop;
  for(const [index,section] of sections.entries()){
    if(index)y-=section[0].space;
    const sectionBottom=y-(section.length?section.reduce((height,row)=>height+row.height,0):31);
    const outline=roundedTable(index?y:tableTop,sectionBottom);
    page+='q\n'+outline+'W n\n';
    if(!index)page+=header;
    if(!section.length)page+=text('Nessun appuntamento nel periodo selezionato.',left+9,y-20);
    for(let first=0;first<section.length;){
      const group=section[first];
      let last=first+1;
      while(last<section.length && section[last].month===group.month)last++;
      const segment=section.slice(first,last);
      const groupTop=y;
      const groupBottom=y-segment.reduce((height,row)=>height+row.height,0);
      if(group.future)page+=fill(left,groupBottom,right-left,groupTop-groupBottom,'light');
      page+=fill(left,groupBottom,columns[1]-left,groupTop-groupBottom,group.future?'future':'light');
      if(first)page+=rule(left,groupTop,right,groupTop,'monthRule',.7);
      const monthSize=group.future?Math.min(size,10.5):size;
      const monthBaseline=(groupTop+groupBottom)/2-monthSize*packedFonts[2].capHeight/2000;
      page+=text(group.monthLabel+(group.future?' '+group.year:''),left+9,monthBaseline,
        {weight:2,pt:monthSize,color:group.future?'blue':'navy'});
      for(const [offset,row] of segment.entries()){
        if(offset)page+=rule(columns[1],y,right,y,'divider',.4);
        const baseline=(count,pt=size)=>y-(row.height-count*leading)/2-(leading+pt)/2+.2;
        row.days.forEach((value,i)=>{
          page+=text(value,centerDay,baseline(row.days.length,row.daySize)-i*leading,
            {weight:2,pt:row.daySize,color:'blue',align:'center'});
        });
        const titleX=columns[2]+9;
        const titleBaseline=baseline(row.eventLines);
        row.title.forEach((value,i)=>{page+=text(value,titleX,titleBaseline-i*leading,{weight:1,scale:row.scale});});
        if(row.badge){
          const {label,size:badgeSize,padding,height}=pendingDateBadge;
          const x=titleX+row.badge.offset;
          const badgeBaseline=titleBaseline-row.badge.line*leading+(size-badgeSize)*.25;
          const badgeBottom=badgeBaseline-2.5;
          page+=rgb.pending+' rg '+roundedTable(badgeBottom+height,badgeBottom,x,x+row.badge.width,height/2)+'f\n';
          page+=text(label,x+padding,badgeBaseline,{weight:1,pt:badgeSize,color:'pendingInk'});
        }
        row.times.forEach((value,i)=>{
          page+=text(value,timeX,baseline(row.times.length,timeSize)-i*leading,{pt:timeSize,color:'muted'});
        });
        y-=row.height;
      }
      page+=rule(columns[1],groupBottom,columns[1],groupTop,'divider');
      first=last;
    }
    page+='Q\n'+rgb.divider+' RG .65 w\n'+outline+'S\n';
  }
  page+=rule(left,38,right,38,'divider',.65);
  return page+text(church,left,23,{weight:2,pt:9,color:'navy'})+
    text('Aggiornato il '+localDate.format(updatedAt),a4.width/2,23,{pt:9,align:'center'})+
    text((index+1)+' / '+total,right,23,{weight:2,pt:9,align:'right'});
}

export function annualProgramPdf(events,{from,to,updatedAt=new Date(),download=false}) {
  const year=from.slice(0,4);
  const fonts=packedFonts.map(pdfFont);
  const layout=paginated(events,year,fonts);
  const pages=layout.pages.map((rows,index)=>renderPage(rows,index,layout.pages.length,layout,fonts,{from,to,year,updatedAt}));

  // Keep the existing dependency-free object/xref writer. Only ASCII is emitted,
  // so byte offsets remain identical in browser Blobs and Worker Responses.
  const objects=['<< /Type /Catalog /Pages 2 0 R /Lang (it-IT) /ViewerPreferences << /DisplayDocTitle true >> >>',''];
  const add=object=>objects.push(object);
  const resources=fonts.map((font,index)=>'/F'+(index+1)+' '+font.register(add)+' 0 R').join(' ');
  const image=add(stream(logoData,'/Type /XObject /Subtype /Image /Width 260 /Height 185'+
    ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode]'));
  const kids=pages.map(content=>{
    const contents=add(stream(content));
    return add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+a4.width+' '+a4.height+']'+
      ' /Resources << /Font << '+resources+' >> /XObject << /Logo '+image+' 0 R >> >> /Contents '+contents+' 0 R >>')+' 0 R';
  });
  objects[1]='<< /Type /Pages /Count '+pages.length+' /Kids ['+kids.join(' ')+'] >>';
  const created=updatedAt.toISOString().slice(0,19).replace(/[-:T]/g,'');
  const title=download?'Programma Chiesa '+year+' - '+church:'CE-Ruchheim  Programma Annuale';
  const info=add('<< /Title ('+title+') /Author ('+church+')'+
    ' /Subject (Programma annuale degli appuntamenti della Chiesa Evangelica Ruchheim.)'+
    ' /Keywords (CE-Ruchheim, Agenda, Programma annuale) /Creator (Agenda Ruchheim) /CreationDate (D:'+created+'Z) /ModDate (D:'+created+'Z) >>');
  let output='%PDF-1.4\n';
  const offsets=objects.map((object,index)=>{
    const offset=output.length;
    output+=(index+1)+' 0 obj\n'+object+'\nendobj\n';
    return offset;
  });
  const xref=output.length;
  return output+'xref\n0 '+(offsets.length+1)+'\n0000000000 65535 f \n'+
    offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size '+(offsets.length+1)+' /Root 1 0 R /Info '+info+' 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
}
