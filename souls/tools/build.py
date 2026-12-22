#!/usr/bin/env python3
"""Сборка Windows тремя архивами до 95 МБ: распаковать все в одну папку. build.py [папка работы]"""
import glob,os,re,subprocess,sys,zipfile,zlib
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P=R+'/game'; W=os.path.abspath(sys.argv[1] if len(sys.argv)>1 else '/tmp/souls-build'); os.makedirs(W,exist_ok=True)
G=os.path.join(os.environ.get('SOULS_TOOLS',os.path.expanduser('~/souls-tools')),'godot'); LIM=92e6; DIR='Безмолвный колокол'
subprocess.run([G,'--headless','--path',P,'--export-release','Windows',W+'/BezmolvnyKolokol.exe'],check=True,stdout=open(W+'/export.log','w'),stderr=subprocess.STDOUT)
z=lambda f:len(zlib.compress(open(f,'rb').read(),6))
G_=[]
for f in sorted(glob.glob(P+'/tex/*.import')+glob.glob(P+'/models/*.import')):
    t=open(f).read(); d=re.search(r'dest_files=\[(.*?)\]',t)[1]; L=[f]+[P+'/'+p for p in re.findall(r'"res://(.*?)"',d)]; G_.append((sum(map(z,L)),L))
for f in glob.glob(P+'/models/*.json'): G_.append((z(f),[f]))
s=[z(W+'/BezmolvnyKolokol.exe')+z(W+'/BezmolvnyKolokol.pck'),0,0]; B=[[],[],[]]
for n,L in sorted(G_,key=lambda x:-x[0]): i=s.index(min(s)); s[i]+=n; B[i]+=L
for i,L in enumerate(B): open(f'{W}/list{i+1}.txt','w').write('\n'.join('res://'+os.path.relpath(f,P)+'\t'+f for f in L))
subprocess.run([G,'--headless','--path',W,'--script',R+'/tools/pack.gd','--',W],check=True)
T=[['BezmolvnyKolokol.exe','BezmolvnyKolokol.pck','dannye1.pck'],['dannye2.pck'],['dannye3.pck']]
open(W+'/ПРОЧТИ.txt','w',encoding='utf-8-sig',newline='\r\n').write(open(R+'/tools/readme_win.txt',encoding='utf-8').read())
T[0].append('ПРОЧТИ.txt')
for i,L in enumerate(T):
    n=f'{W}/bezmolvny-kolokol-windows-{i+1}-iz-3.zip'
    with zipfile.ZipFile(n,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as q:
        for f in L: q.write(W+'/'+f,DIR+'/'+f)
    b=os.path.getsize(n); print(n,round(b/1e6,1),'МБ'); assert b<95e6
