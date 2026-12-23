"""Review-only workbook parser; does not print credentials or write input rows to disk.
Output JSON records ONLY for a private staging loader, never commit the output.
Input layout contract: this version accepts the supplied Target, staff and Memo sheets.
"""
import argparse, datetime, json, re
from decimal import Decimal
import openpyxl
from openpyxl.utils import get_column_letter

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('workbook')
    a=arg.parse_args()
    w=openpyxl.load_workbook(a.workbook,read_only=True,data_only=True)
    records=[]
    def add(kind,key,payload,ref):
        records.append(dict(kind=kind,source_key=key,payload=payload,source_ref=ref))
    targets=w['Target']
    rows=list(targets.values)
    expected=['CTW 5FL','Fashion Island','CTW 2FL','Siam Center']
    for month, rownums in [('2026-11',[4,5,7,8]),('2026-12',[51,52,54,55])]:
        for i,label in zip(rownums,expected):
            row=rows[i-1]
            if row[0]!=label or not isinstance(row[2],(float,int)): raise ValueError('Unexpected target layout')
            add('MONTHLY_TARGET',month+':'+label,{'month':month,'branch':label,'target_satang':int(Decimal(str(row[2]))*100),'state':'REVIEW'},f'Target!C{i}')
    for month,start,end in [('2026-11',2,44),('2026-12',49,91)]:
        lines=[]
        for i in range(start,end+1):
            row=rows[i-1]
            # Rule text is held only as candidate, not executable payroll policy;
            # omit column H which lists employee names.
            vals={get_column_letter(c):str(row[c-1]) for c in [5,6,7,9] if c<=len(row) and row[c-1] is not None}
            if vals:lines.append({'row':i,'cells':vals})
        add('TARGET_RULE_REVIEW',month,{'month':month,'lines':lines,'state':'REVIEW_NOT_APPROVED'},f'Target!E{start}:I{end}')
    schedule=list(w['ตารางพนักงาน'].values)
    # Exact blocks and header labels confirmed from supplied workbook; future months require new mapping.
    branches=[(r'CTW\s*F\.?\s*5','CTW 5FL'),(r'CTW\s*F\.?\s*2','CTW 2FL'),(r'\bFS\b','Fashion Island'),(r'\bSiam\b','Siam Center')]
    legend={'MN':('09:00','18:00'),'AM':('10:00','19:00'),'AT':('11:00','20:00'),'PM':('13:00','22:00'),'AR':('11:00','20:00')}
    for year,month,datecol,cols in [(2026,12,2,range(3,9)),(2027,1,12,range(13,17))]:
        for i in range(4,35):
            row=schedule[i-1]
            day=int(row[datecol-1])
            date=datetime.date(year,month,day).isoformat()
            for c in cols:
                value=row[c-1] if c<=len(row) else None
                if value is None:continue
                name=str(schedule[2][c-1]).strip()
                raw=str(value).strip()
                status='PLANNED_WORK'
                if raw.lower()=='day off': status='DAY_OFF'
                elif raw.upper() in ['AL','SL','PH']:status='UNAVAILABLE' # never retain sensitive leave reason
                candidates=[v for p,v in branches if re.search(p,raw,re.I)]
                branch=candidates[0] if len(candidates)==1 and status=='PLANNED_WORK' else None
                tm=re.search(r'(\d{1,2})[.:](\d{2})\s*-\s*(\d{1,2})[.:](\d{2})',raw)
                times=None
                if tm:times=[f'{int(tm[1]):02}:{tm[2]}',f'{int(tm[3]):02}:{tm[4]}']
                elif raw in legend:times=list(legend[raw])
                # Retain no raw reason, no private notes, no verified/paid overtime inference.
                review=(status=='PLANNED_WORK' and (branch is None or times is None or 'OT' in raw or 'EV' in raw))
                payload={'date':date,'employee_source_label':name,'status':status,'branch':branch,'start':times[0] if times else None,'end':times[1] if times else None,'review_needed':review,'planned_only':True}
                add('PLANNED_SHIFT_REVIEW',f'{date}:{c}',payload,f'ตารางพนักงาน!{get_column_letter(c)}{i}')
    memo=list(w['Memo Promotion'].values)
    for left,right in [(1,8),(12,18)]:
        rows=[]
        for i,row in enumerate(memo,1):
            cells={get_column_letter(c):row[c-1] for c in range(left,right+1) if c<=len(row) and row[c-1] is not None}
            if cells: rows.append({'row':i,'cells':cells})
        doc=str(memo[6][left+1])
        add('PROMOTION_MEMO_REVIEW',doc,{'starts':'2026-12-01','ends':'2026-12-31','rows':rows,'state':'REVIEW_NOT_PUBLISHED'},f'Memo Promotion!{get_column_letter(left)}:{get_column_letter(right)}')
    print(json.dumps(records,ensure_ascii=False,default=str))
if __name__=='__main__':main()
