"""Собирает детали models/kit/*.glb (промежуточные, лежат в tools/out/kit) в один game/models/kit.glb."""
import json,struct,glob,os
T=os.path.dirname(os.path.abspath(__file__)); b=bytearray(); J=dict(asset={'version':'2.0'},scene=0,scenes=[{'nodes':[]}],nodes=[],meshes=[],accessors=[],bufferViews=[],materials=[],buffers=[{}]); M={}
for f in sorted(glob.glob(T+'/out/kit/*.glb')):
    d=open(f,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n]); B=d[28+n:]; o=len(b); bv=len(J['bufferViews']); ac=len(J['accessors'])
    b+=B; b+=b'\0'*(-len(b)%4)
    for v in j['bufferViews']: v['byteOffset']=v.get('byteOffset',0)+o; J['bufferViews'].append(v)
    for a in j['accessors']: a['bufferView']+=bv; J['accessors'].append(a)
    for m in j['meshes']:
        for p in m['primitives']:
            p['attributes']={k:v+ac for k,v in p['attributes'].items()}; p['indices']+=ac; nm=j['materials'][p['material']]['name']
            if nm not in M: M[nm]=len(J['materials']); J['materials'].append({'name':nm,'doubleSided':True})
            p['material']=M[nm]
        J['meshes'].append(m); J['nodes'].append({'name':m['name'],'mesh':len(J['meshes'])-1}); J['scenes'][0]['nodes'].append(len(J['nodes'])-1)
J['buffers'][0]['byteLength']=len(b); s=json.dumps(J,separators=(',',':')).encode(); s+=b' '*(-len(s)%4)
open(T+'/../game/models/kit.glb','wb').write(struct.pack('<4sII',b'glTF',2,28+len(s)+len(b))+struct.pack('<I4s',len(s),b'JSON')+s+struct.pack('<I4s',len(b),b'BIN\0')+bytes(b)); print('kit.glb',len(J['meshes']),'деталей',len(b)//1024,'КБ')
