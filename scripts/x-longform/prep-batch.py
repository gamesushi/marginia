"""prep-batch.py <in.json> <batchname> — 给一批候选写注册表、分板块；中文原文直接写译稿（same_lang），英文导出待译块"""
import json,re,subprocess,sys,os
src,name=sys.argv[1],sys.argv[2]
top=json.load(open(src))
au=json.load(open('scripts/x-longform/authors.json')); reg=json.load(open('scripts/x-longform/import-registry.json'))
clean=lambda s:re.sub(r'[^\w\s.\'’&·-]','',s,flags=re.U).strip()
R=[('AI 视频',r'视频|剪辑|数字人|短剧|动画|口播|运镜|video|animation|film'),('游戏开发',r'游戏|game'),
   ('财经',r'美股|投资|央行|经济|比特币|金融|股|基金|invest|market|stock|money|bitcoin|crypto|trading|econom|wealth|rich|quant'),
   ('传播',r'小红书|公众号|涨粉|自媒体|起号|流量|grow on x|audience|creator|brand|marketing|ads|viral|followers'),
   ('商业',r'闲鱼|副业|赚钱|出海|变现|生意|startup|business|company|founder|saas|revenue|\$\d'),
   ('个人成长',r'育儿|成长|认知|学习|自律|人生|习惯|life|habit|learn|discipline|career|mind|focus|brain|health'),
   ('AI',r'.')]
def board(t):
    for b,p in R:
        if re.search(p,t,re.I): return b
os.makedirs('scripts/x-longform/items',exist_ok=True)
for x in top:
    nm=clean((au.get(x['handle'].lower(),{}).get('name') or x['handle']).split('|')[0]) or x['handle']
    if nm.isupper() and len(nm)>4: nm=nm.title()
    b=board(x['title']); x['board']=b
    tags=['洞察','KOL 合集',b,nm,'insight']
    if b in('AI 视频','游戏开发'): tags.insert(2,'AI')
    slug=('zh_'+x['id']) if x['lang2']=='zh' else (re.sub(r'[^A-Za-z0-9]+','_',x['title']).strip('_')[:80] or x['id'])
    reg[x['id']]={'handle':x['handle'],'author':nm,'dir':'X_Longform/'+x['handle'],'slug':slug,'tags':tags}
    if x['lang2']=='zh':
        fx=json.load(open(f"scripts/x-articles/fx_{x['id']}.json"))['tweet']['article']
        first=next((bk['text'] for bk in fx['content']['blocks'] if len(bk.get('text',''))>30),'')
        json.dump({'title_chs':fx['title'].strip(),'description':(fx.get('preview_text') or first).strip().replace('\n',' ')[:90],'same_lang':True,'translations':{}},open(f"scripts/kol-translations/{x['id']}.json",'w'),ensure_ascii=False,indent=1)
    else:
        subprocess.run(['node','scripts/import-kol-articles.mjs','--items',x['id'],f"scripts/x-longform/items/{x['id']}.json"],check=True)
json.dump(reg,open('scripts/x-longform/import-registry.json','w'),ensure_ascii=False,indent=1)
json.dump(top,open(f'scripts/x-longform/{name}.json','w'),ensure_ascii=False,indent=1)
from collections import Counter; print(len(top),Counter(x['board'] for x in top))
