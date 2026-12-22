import {satang} from '../shared/core.ts';
export const documentTypes=['Daily Sale','Credit Card Settlement','QR / Bank Transfer','Alipay / WeChat','Cash & Float','Cash Deposit','Other Documents'] as const;
export function reconcile(expected:number|null,reviewed:number|null){ 
 if(expected===null||reviewed===null)return {status:'PENDING_VERIFICATION',differenceSatang:null};
 const difference=satang(satang(reviewed)-satang(expected));
 return {status:difference===0?'MATCHED':'DISCREPANCY',differenceSatang:difference};
}
export type Evidence={type:typeof documentTypes[number];status:'UPLOADED'|'NOT_APPLICABLE'|'MISSING'|'PENDING';reason?:string;verified?:boolean};
export function missingDocuments(required:readonly Evidence['type'][],evidence:readonly Evidence[]){
 return required.filter(type=>!evidence.some(e=>e.type===type&&(e.status==='UPLOADED'||(e.status==='NOT_APPLICABLE'&&e.verified===true&&!!e.reason?.trim()))));
}
export function driveQuota(limit:number|null,usage:number|null){
 if(limit===null||usage===null||!Number.isSafeInteger(limit)||!Number.isSafeInteger(usage)||limit<0||usage<0)return {status:'UNKNOWN',remainingBytes:null};
 const remaining=Math.max(0,limit-usage);
 return {status:remaining<=3_000_000_000?'LOW':'OK',remainingBytes:remaining};
}
