"""Готовит данные игры для Unreal: ../unreal/Source. ~/souls-tools/venv/bin/python tools/ue_export.py  (до него: tools/run.sh cpu res://dev/bake.tscn)
Оси: glTF и Godot (x, h, z) -> Unreal (x, z, h)*100. Так же переставляет оси импорт glTF в самом Unreal, поэтому доворачивать ничего не надо."""
import json,struct,re,os,shutil,math
import numpy as np
from PIL import Image
T=os.path.dirname(os.path.abspath(__file__)); G=T+'/../game/'; O=T+'/../unreal/Source/'
CT={5120:'i1',5121:'u1',5122:'i2',5123:'u2',5125:'u4',5126:'f4'}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(p):
    d=open(p,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n]); B=d[28+n:]
    def acc(i):
        a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; t=np.dtype('<'+CT[a['componentType']]); k=NC[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',0)
        if st and st!=t.itemsize*k: r=np.stack([np.frombuffer(B,t,k,o+q*st) for q in range(a['count'])])
        else: r=np.frombuffer(B,t,a['count']*k,o).reshape(-1,k)
        return r.astype('f4')/255 if a.get('normalized') and t.itemsize==1 else r
    out={}
    for nd in j['nodes']:
        if 'mesh' not in nd: continue
        out[nd['name']]=[(j['materials'][p['material']]['name'],{**{k:acc(v) for k,v in p['attributes'].items()},'I':acc(p['indices']).ravel()}) for p in j['meshes'][nd['mesh']]['primitives']]
    return out,j
class Glb: # AO, кромка, гибкость и случайность едут в UV1 и UV2: цвет вершин Unreal может перекодировать, развёртку нет
    def __init__(s): s.b=bytearray(); s.J=dict(asset={'version':'2.0'},scene=0,scenes=[{'nodes':[]}],nodes=[],meshes=[],accessors=[],bufferViews=[],materials=[],buffers=[{}]); s.M={}
    def acc(s,a,ty,tgt):
        a=np.ascontiguousarray(a); o=len(s.b); s.b+=a.tobytes(); s.b+=b'\0'*(-len(s.b)%4); s.J['bufferViews'].append(dict(buffer=0,byteOffset=o,byteLength=a.nbytes,target=tgt)); d=dict(bufferView=len(s.J['bufferViews'])-1,componentType={'f4':5126,'u2':5123,'u4':5125}[a.dtype.str[1:]],count=len(a),type=ty)
        if ty=='VEC3' and tgt==34962: d['min']=a.min(0).tolist(); d['max']=a.max(0).tolist()
        s.J['accessors'].append(d); return len(s.J['accessors'])-1
    def mesh(s,n,prims):
        P=[]
        for mat,a in prims:
            if mat not in s.M: s.M[mat]=len(s.M); s.J['materials'].append({'name':mat,'doubleSided':True})
            C=a.get('COLOR_0'); k=len(a['POSITION']); C=np.tile(np.float32([1,0,0,.5]),(k,1)) if C is None else C; I=a['I'].astype('u4' if k>65535 else 'u2')
            at={'POSITION':s.acc(a['POSITION'].astype('f4'),'VEC3',34962),'NORMAL':s.acc(a['NORMAL'].astype('f4'),'VEC3',34962),'TEXCOORD_0':s.acc(a['TEXCOORD_0'].astype('f4'),'VEC2',34962),'TEXCOORD_1':s.acc(C[:,:2].astype('f4'),'VEC2',34962),'TEXCOORD_2':s.acc(C[:,2:4].astype('f4'),'VEC2',34962)}
            P.append(dict(attributes=at,indices=s.acc(I,'SCALAR',34963),material=s.M[mat]))
        s.J['meshes'].append(dict(name=n,primitives=P)); s.J['nodes'].append(dict(name=n,mesh=len(s.J['meshes'])-1)); s.J['scenes'][0]['nodes'].append(len(s.J['nodes'])-1)
    def save(s,p):
        s.J['buffers'][0]['byteLength']=len(s.b); h=json.dumps(s.J,separators=(',',':')).encode(); h+=b' '*(-len(h)%4); open(p,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(h)+len(s.b))+struct.pack('<I4s',len(h),b'JSON')+h+struct.pack('<I4s',len(s.b),b'BIN\0')+bytes(s.b)); print(os.path.basename(p),len(s.J['meshes']),'сеток',(28+len(h)+len(s.b))>>20,'МБ')
W=json.load(open(G+'data/world.json')); K=W['kinds']; slots={}; bounds={}; used=set()
def note(n,pr):
    slots[n]=[p[0] for p in pr]; used.update(slots[n]); V=np.concatenate([p[1]['POSITION'] for p in pr]); bounds[n]=[V.min(0)[[0,2,1]].tolist(),V.max(0)[[0,2,1]].tolist()] # уже в осях Unreal, метры
kit,_=load(G+'models/kit.glb'); nat,_=load(G+'models/nature.glb'); wp,_=load(G+'models/weapons.glb'); g=Glb(); miss=[]
for k in K+['bell','leaf','cedar_l1','pine_l0']:
    n=k.replace('m:','m_'); src=nat.get(k[2:]) if k.startswith('m:') else kit.get(k)
    if n in slots: continue
    if src is None: miss.append(k); continue
    g.mesh(n,src); note(n,src)
g.save(O+'kit.glb'); print('нет деталей:',miss)
# герой: сетка в позе
P=json.load(open(T+'/out/hero_pose.json')); H,hj=load(G+'models/hero.glb'); names=[hj['nodes'][i]['name'] for i in hj['skins'][0]['joints']]; fx=lambda s:re.sub(r'[.:/@%]','_',s); PJ={fx(k):v for k,v in P['joints'].items()}; JM=np.array([PJ[fx(n)] for n in names]).reshape(-1,3,4)
def pose(a):
    j=a['JOINTS_0'].astype(int); w=a['WEIGHTS_0'].astype('f4'); w=w/np.maximum(w.sum(1,keepdims=True),1e-6); M=(JM[j]*w[...,None,None]).sum(1); p=np.einsum('nij,nj->ni',M[:,:,:3],a['POSITION'])+M[:,:,3]; n=np.einsum('nij,nj->ni',M[:,:,:3],a['NORMAL']); return {**a,'POSITION':p,'NORMAL':n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-6)}
hero=[(m,pose(a)) for pr in H.values() for m,a in pr]; A=np.array(P['att'][0]).reshape(3,4)
hero+=[(m,{**a,'POSITION':a['POSITION']@A[:,:3].T+A[:,3],'NORMAL':a['NORMAL']@A[:,:3].T}) for m,a in wp['katana']]
g=Glb(); g.mesh('hero',hero); note('hero',hero); g.save(O+'hero.glb')
# рельеф: плитки 32 м с шагом 0.5 м, раскраска в UV1/UV2, край с юбкой не нужен — точки соседних плиток совпадают
nx,ny,S,x0,y0=W['nx'],W['ny'],W['s'],W['x0'],W['y0']; Z=np.fromfile(G+'data/height.bin','<f4').reshape(ny,nx); gy,gx=np.gradient(Z,S); N=np.stack([-gx,np.ones_like(gx),gy],-1); N/=np.linalg.norm(N,axis=-1,keepdims=True); im=Image.open(open(G+'data/splat.dat','rb')); SP=np.asarray(im.convert('RGBA'),'f4')/255; print('раскраска',im.size,im.mode,'рельеф',(nx,ny))
g=Glb(); q=np.arange(64)[:,None]*65+np.arange(64)[None]; I=np.stack([q,q+1,q+65,q+65,q+1,q+66],-1).ravel() # обход: наружу вверх при z=-y
for a in range((nx-1)//64):
    for b in range((ny-1)//64):
        sl=np.s_[b*64:b*64+65,a*64:a*64+65]; X,Y=np.meshgrid(x0+np.arange(a*64,a*64+65)*S,y0+np.arange(b*64,b*64+65)*S); sy=np.clip((np.arange(b*64,b*64+65)*im.size[1]/ny),0,im.size[1]-1).astype(int); sx=np.clip((np.arange(a*64,a*64+65)*im.size[0]/nx),0,im.size[0]-1).astype(int)
        V=np.stack([X,Z[sl],-Y],-1).reshape(-1,3); n=f'ground_{a}_{b}'; pr=[('ground',dict(POSITION=V,NORMAL=N[sl].reshape(-1,3),TEXCOORD_0=np.stack([X,-Y],-1).reshape(-1,2),COLOR_0=SP[np.ix_(sy,sx)].reshape(-1,4),I=I))]; g.mesh(n,pr); note(n,pr)
t=V[I[:3]]; assert np.cross(t[1]-t[0],t[2]-t[0])[1]>0,'рельеф вывернут'
g.save(O+'terrain.glb')
# расстановка: вид, место, поворот, размер. Отражение осей (y<->z) меняет знак угла: кватернион (x,y,z,w) -> (-x,-z,-y,w)
R=np.fromfile(G+'data/inst.bin','<f4').reshape(-1,12); half=R[:,4:7]/2; c,s=np.cos(half),np.sin(half)
def mul(a,b): ax,ay,az,aw=a; bx,by,bz,bw=b; return(aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw,aw*bw-ax*bx-ay*by-az*bz)
o=np.zeros(len(R)); qx,qy,qz,qw=mul(mul((o,s[:,0],o,c[:,0]),(s[:,1],o,o,c[:,1])),(o,o,s[:,2],c[:,2]))
np.stack([R[:,0],R[:,1]*100,-R[:,2]*100,R[:,3]*100,-qx,-qz,-qy,qw,R[:,7],R[:,8],R[:,9]],-1).astype('<f4').tofile(O+'inst.bin')
# материалы из mats.gd
src=open(G+'src/mats.gd').read()
def tab(n):
    b=re.search(r'const %s:=(\{.*?\n?\})\n'%n,src,re.S).group(1); b=re.sub(r'Color\(([^)]*)\)',r'[\1]',b); b=re.sub(r'#.*','',b); return eval(b,{'__builtins__':{}})
CH,EN,LF,GR=[tab(n) for n in('CH','EN','LF','GR')]; M={}; tex=set(); has=lambda t:next((e for e in('.jpg','.png') if os.path.exists(G+'tex/'+t+e)),None)
def tx(t,m='arm'):
    d={'Alb':t+'_diff','Nrm':t+'_nor','Arm':t+'_arm'}; d={k:v for k,v in d.items() if has(v) and (k!='Arm' or m)}; tex.update(d.values()); return d
flat=lambda c:list(c)+[1]*(4-len(c))
def params(p,tint): v={'tint':flat(tint)}; s={}; [v.__setitem__(k,flat(x)) if isinstance(x,list) else s.__setitem__(k,x) for k,x in p.items() if not isinstance(x,str)]; return s,v
for n in sorted(used):
    if n=='ground': M[n]=dict(m='ground',t={}); continue
    cloth=n in CH and n not in EN or (n in CH and n in slots['hero'])
    if cloth: s,v=params(CH[n][2],CH[n][1]); s.setdefault('keep',.35); s.setdefault('vary',.25); M[n]=dict(m='prop',t=tx(CH[n][0]),s={**s,'cloth':1},v=v)
    elif n in EN: s,v=params(EN[n][3],EN[n][2]); M[n]=dict(m='prop_tri' if 'tri' in EN[n][0] else 'prop',t=tx(EN[n][1]),s=s,v=v)
    elif n in LF: s,v=params(LF[n][4],LF[n][1]); v['tint2']=flat(LF[n][2]); v['back']=flat(LF[n][3]); M[n]=dict(m='leaf',t=tx(LF[n][0],0),s=s,v=v)
    elif n in GR: c=GR[n]; M[n]=dict(m='grass',t={},s={'backk':c[2],'flex':c[3]},v={'col':flat(c[0]),'tip':flat(c[1])})
    elif n in('glow','lamp_paper','shoji_lit','flame','coal_hot','ember'): M[n]=dict(m='glow',t={},s={'e':{'glow':5,'lamp_paper':3.4,'shoji_lit':.55,'flame':9,'coal_hot':5,'ember':6}[n],'ribs':float(n=='lamp_paper')},v={'tint':[1,.46,.15,1]})
    elif n.startswith('blade'): M[n]=dict(m='flat',s={'rough':.24,'metal':1},v={'tint':[.62,.66,.72,1]})
    elif n in('hair','saya','dark','ink','eye'): M[n]=dict(m='flat',s={'rough':{'hair':.72,'saya':.2,'eye':.15}.get(n,.9),'metal':0},v={'tint':{'hair':[.014,.012,.013,1],'saya':[.02,.014,.016,1]}.get(n,[.006,.005,.006,1])})
    elif n=='mask': d=tx('mask_hero',0); d['Crack']='mask_hero_crack'; tex.add('mask_hero_crack'); M[n]=dict(m='mask',t=d,s={},v={})
    elif n.startswith('m_') and has(n+'_diff'):
        gr=any(n.startswith('m_'+k) for k in('fern','weed','grass','shrub','nettle')); d=tx(n)
        M[n]=dict(m='grass',t={'Alb':d['Alb']},s={'backk':.3,'flex':.55,'use_tex':1},v={'tint':[.56,.58,.36,1] if 'fern' in n else [.5,.53,.32,1]}) if gr else dict(m='prop',t=d,s={'keep':.8,'moss':.1,'vary':.2,'damp':1},v={'tint':[.72,.71,.7,1]})
    else: print('!! материал не описан:',n)
gt={'La':'forest_leaves_03','Ma':'brown_mud_leaves_01','Pa':'rocky_trail','Ra':'rock_pitted_mossy'}; M['ground']['t']={**{k:v+'_diff' for k,v in gt.items()},**{k[0]+'n':v+'_nor' for k,v in gt.items()},'Lit':'litter_diff','Litn':'litter_nor'}; tex.update(M['ground']['t'].values()); tex.add('moon')
for n,c in(('flat_nor',(128,128,255)),('flat_arm',(255,220,0)),('flat_white',(255,255,255))): Image.new('RGB',(8,8),c).save(O+f'tex/{n}.png')
files={t:'../../game/tex/'+t+has(t) for t in sorted(tex)}; files.update({n:f'tex/{n}.png' for n in('flat_nor','flat_arm','flat_white')})
bl=[o for o in W['obj'] if o['t']=='bell'][:1]; hz=lambda x,y:float(Z[int(round((y-y0)/S)),int(round((x-x0)/S))]); C=lambda x,y,h:[x*100,-y*100,(hz(x,y)+h)*100]
ROLL=json.load(open(T+'/ue_shots.json')); cams={k:dict(p=C(*v[0]),t=C(*v[1]),fov=v[2],f=v[3]) for k,v in ROLL['cams'].items()}; h=ROLL['hero']
json.dump(dict(kinds=[k.replace('m:','m_') for k in K],slots=slots,bounds=bounds,mats=M,tex=files,lamps=[dict(p=[l['p'][0]*100,-l['p'][1]*100,l['p'][2]*100],e=l['e'],r=l['r'],c=l['c'],fog=l['fog']) for l in W['lamps']],cams=cams,hero=dict(p=C(h[0],h[1],.02),yaw=h[2]),bell=[bl[0]['x']*100,-bl[0]['y']*100,bl[0]['z']*100] if bl else None),open(O+'scene.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(M),'материалов',len(files),'текстур',len(R),'предметов'); print('герой',bounds['hero'])
