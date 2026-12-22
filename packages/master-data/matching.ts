type Rule={id:string;collectionId:string;kind:'exact'|'size2'|'nameColor';key:string};
const norm=(x:string)=>x.normalize('NFKC').trim().toUpperCase();
export function matchCollection(rules:readonly Rule[],sku:string,nameColor:string){
 const s=norm(sku),nc=norm(nameColor);
 const matched=rules.filter(r=>{
  const key=norm(r.key);
  if(r.kind==='exact')return s===key;
  if(r.kind==='nameColor')return nc===key;
  if(r.kind==='size2'){
   if(!key.endsWith('**')||key.slice(0,-2).includes('*'))throw new Error('INVALID_WILDCARD');
   return s.startsWith(key.slice(0,-2))&&/^\d{2}$/.test(s.slice(key.length-2));
  }
  return false;
 });
 const exact=matched.filter(r=>r.kind==='exact'), candidates=exact.length?exact:matched;
 const ids=[...new Set(candidates.map(x=>x.collectionId))];
 return ids.length===1?{status:'MATCHED',collectionId:ids[0]}:ids.length>1?{status:'CONFLICT',collectionId:null}:{status:'UNMAPPED',collectionId:null};
}
