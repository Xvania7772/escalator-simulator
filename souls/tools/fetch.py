"""Скачивает материалы и модели Poly Haven (CC0) в souls/game/ph. python3 fetch.py"""
import json,os,urllib.request,time
from concurrent.futures import ThreadPoolExecutor
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game','ph'); H={'User-Agent':'souls-asset-fetch'}
MODELS='fern_02 rock_moss_set_01 rock_moss_set_02 weed_plant_02 antique_katana_01 boulder_01 dead_tree_trunk tree_stump_01 grass_medium_01 wooden_bucket_01 wicker_basket_01 wooden_barrels_01 shrub_03 nettle_plant root_cluster_01 rock_07 namaqualand_boulder_05'.split()
TEX={'2k':'rock_pitted_mossy forest_leaves_03 japanese_cedar_bark weathered_peeling_timber'.split(),'1k':'forest_ground_04 hessian_230 rough_linen reed_roof_04 rusty_metal_02 brown_leather quatrefoil_jacquard_fabric snow_02 rock_face_03 brown_mud_leaves_01 weathered_planks japanese_wooden_wall thatch_roof_angled grey_roof_tiles_02 clay_plaster mossy_cobblestone rocky_trail pine_bark cotton_jersey'.split()}
def get(u,p=None):
    err=None
    for i in range(6):
        try:
            b=urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=60).read()
            if p: os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'wb').write(b)
            return b
        except Exception as e: err=e; time.sleep(1+i)
    print('FAIL',u,err)
def plan(k):
    kind,n,res=k; d=json.loads(get('https://api.polyhaven.com/files/'+n)); r=[]
    if kind=='m':
        g=d['gltf']['1k']['gltf']; b=f'{R}/models/{n}/'; r.append((g['url'],b+n+'.gltf')); r+=[(v['url'],b+p) for p,v in g['include'].items()]
    else:
        for m in('Diffuse','nor_gl','arm'):
            if m in d: r.append((d[m][res]['jpg']['url'],f'{R}/tex/{n}_{m}.jpg'))
            else: print('нет карты',n,m,list(d))
    return r
with ThreadPoolExecutor(12) as ex:
    J=[j for r in ex.map(plan,[('m',x,0) for x in MODELS]+[('t',x,q) for q in TEX for x in TEX[q]]) for j in r]; J=[j for j in J if not os.path.exists(j[1])]; list(ex.map(lambda j:get(*j),J)); print(len(J),'файлов')
