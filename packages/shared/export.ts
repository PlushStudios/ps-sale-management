/** CSV and XLSX writers for scoped exports (OPS-03). Text that a spreadsheet would run as a formula is neutralised. */
import {crc32} from 'node:zlib';

export type Cell=string|number|null;
export type Sheet=Readonly<{name:string;rows:readonly (readonly Cell[])[]}>;
const safe=(v:string)=>/^[=+\-@\t\r]/.test(v)?"'"+v:v;
export function toCsv(sheet:Sheet):Buffer{
  const cell=(v:Cell)=>v===null?'':typeof v==='number'?String(v):`"${safe(v).replaceAll('"','""')}"`;
  return Buffer.from('\ufeff'+sheet.rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n','utf8'); // the BOM lets Excel read Thai
}
const xml=(v:string)=>v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
const column=(n:number):string=>(n>25?column(Math.floor(n/26)-1):'')+String.fromCharCode(65+n%26);
/** Uncompressed ZIP: enough for a small workbook and needs no dependency. */
function zip(files:readonly (readonly [string,string])[]):Buffer{
  const local:Buffer[]=[], central:Buffer[]=[];let offset=0;
  for(const [name,text] of files){
    const data=Buffer.from(text,'utf8'), path=Buffer.from(name), common=Buffer.alloc(26);
    common.writeUInt16LE(20,0);common.writeUInt16LE(0x0800,2);common.writeUInt16LE(33,8); // 1980-01-01
    common.writeUInt32LE(crc32(data),10);common.writeUInt32LE(data.length,14);common.writeUInt32LE(data.length,18);common.writeUInt16LE(path.length,22);
    local.push(Buffer.from('PK\x03\x04','latin1'),common,path,data);
    const tail=Buffer.alloc(14);tail.writeUInt32LE(offset,10);
    central.push(Buffer.from('PK\x01\x02\x14\x00','latin1'),common,tail,path);
    offset+=30+path.length+data.length;
  }
  const directory=Buffer.concat(central), end=Buffer.alloc(22);
  end.write('PK\x05\x06',0,'latin1');end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,directory,end]);
}
export function toXlsx(sheet:Sheet):Buffer{
  const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', main='http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships', pack='http://schemas.openxmlformats.org/package/2006';
  const rows=sheet.rows.map((r,y)=>`<row r="${y+1}">${r.map((v,x)=>v===null?'':typeof v==='number'?`<c r="${column(x)}${y+1}"><v>${v}</v></c>`:`<c r="${column(x)}${y+1}" t="inlineStr"><is><t xml:space="preserve">${xml(safe(v))}</t></is></c>`).join('')}</row>`).join('');
  return zip([
    ['[Content_Types].xml',`${head}<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`],
    ['_rels/.rels',`${head}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',`${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="${xml(sheet.name.replace(/[\\/?*[\]:]/g,' ').slice(0,31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels',`${head}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml',`${head}<worksheet xmlns="${main}"><sheetData>${rows}</sheetData></worksheet>`]
  ]);
}
