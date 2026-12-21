"""Скачивает материалы Poly Haven (CC0). Запуск: python3 fetch_assets.py <папка проекта Godot>"""
import json,os,sys,urllib.request,time
from concurrent.futures import ThreadPoolExecutor
out=os.path.join(sys.argv[1],'ph'); H={'User-Agent':'souls-asset-fetch'}
MODELS=['fern_02','rock_moss_set_01','rock_moss_set_02','weed_plant_02','antique_katana_01']
TEX={'japanese_cedar_bark':'2k','forest_leaves_03':'2k','forest_ground_04':'2k','rock_pitted_mossy':'2k','weathered_peeling_timber':'2k','hessian_230':'1k','rough_linen':'1k','reed_roof_04':'2k','rusty_metal_02':'1k'}
HDRI={'qwantani_moonrise_puresky':'2k'}
def get(u,p=None):
    for i in range(5):
        try:
            b=urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=60).read()
            if p: os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'wb').write(b)
            return b
        except Exception as e:
            err=e; time.sleep(1+i)
    print('FAIL',u,err)
info=lambda n: json.loads(get('https://api.polyhaven.com/files/'+n))
jobs=[]
def plan(k):
    kind,n=k; d=info(n); r=[]
    if kind=='m':
        g=d['gltf']['1k']['gltf']; b=f'{out}/models/{n}/'
        r.append((g['url'],b+n+'.gltf')); r+=[(v['url'],b+p) for p,v in g['include'].items()]
    elif kind=='t':
        for m in('Diffuse','nor_gl','arm'):
            if m in d: r.append((d[m][TEX[n]]['jpg']['url'],f'{out}/tex/{n}_{m}.jpg'))
            else: print('no map',n,m)
    else: r.append((d['hdri'][HDRI[n]]['hdr']['url'],f'{out}/hdri/{n}.hdr'))
    return r
with ThreadPoolExecutor(12) as ex:
    for r in ex.map(plan,[('m',x) for x in MODELS]+[('t',x) for x in TEX]+[('h',x) for x in HDRI]): jobs+=r
    jobs=[j for j in jobs if not os.path.exists(j[1])]
    list(ex.map(lambda j:get(*j),jobs))
print(len(jobs),'файлов')
