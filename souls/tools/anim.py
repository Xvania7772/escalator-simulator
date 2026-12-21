"""Готовые движения KayKit -> game/data/anims.bin (30 к/с, кватернионы костей + таз). python anim.py"""
import json,struct,glob,os,math,sys
import numpy as np
from scipy.spatial.transform import Rotation as Ro, Slerp
TOOLS=os.environ.get('SOULS_TOOLS',os.path.expanduser('~/souls-tools')); SRC=glob.glob(TOOLS+'/assets/*Skeletons*/addons/*/Characters/gltf/Skeleton_Warrior.glb')[0]
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game','data'); os.makedirs(OUT,exist_ok=True)
b=open(SRC,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+n]); BIN=b[28+n:]
CT={5126:('f4',4),5123:('u2',2),5121:('u1',1),5120:('i1',1),5122:('i2',2)}; NC={'SCALAR':1,'VEC3':3,'VEC4':4,'MAT4':16}
def acc(i):
    a=J['accessors'][i]; v=J['bufferViews'][a['bufferView']]; t,s=CT[a['componentType']]; c=NC[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); x=np.frombuffer(BIN,t,a['count']*c,o).reshape(-1,c).astype(float)
    return x/{'i2':32767,'u1':255,'u2':65535,'i1':127}.get(t,1) if a.get('normalized') else x
BONES='root hips spine chest head upperarm.l lowerarm.l wrist.l hand.l handslot.l upperarm.r lowerarm.r wrist.r hand.r handslot.r upperleg.l lowerleg.l foot.l toes.l upperleg.r lowerleg.r foot.r toes.r'.split()
nodes=J['nodes']; id_={x['name']:i for i,x in enumerate(nodes)}; REST={k:(np.array(nodes[id_[k]].get('translation',[0,0,0])),np.array(nodes[id_[k]].get('rotation',[0,0,0,1]))) for k in BONES}
PAR={}
for i,x in enumerate(nodes):
    for c in x.get('children',[]): PAR[nodes[c]['name']]=x['name']
FPS=30; C={}
for a in J['animations']:
    T=max(acc(s['input'])[-1,0] for s in a['samplers']); F=max(1,int(round(T*FPS))+1); t=np.linspace(0,T,F); Q=np.tile(np.array([REST[k][1] for k in BONES]),(F,1,1)); H=np.tile(REST['hips'][0],(F,1)); R0=np.zeros((F,3))
    for c in a['channels']:
        k=nodes[c['target']['node']]['name']; s=a['samplers'][c['sampler']]
        if k not in BONES: continue
        ti,v=acc(s['input'])[:,0],acc(s['output'])
        if s.get('interpolation')=='CUBICSPLINE': v=v[1::3]
        if c['target']['path']=='rotation':
            if len(ti)>1: Q[:,BONES.index(k)]=Slerp(ti,Ro.from_quat(v))(np.clip(t,ti[0],ti[-1])).as_quat()
            else: Q[:]=Q; Q[:,BONES.index(k)]=v[0]
        elif c['target']['path']=='translation' and k in('hips','root'):
            q=np.stack([np.interp(t,ti,v[:,j]) for j in range(3)],1)
            if k=='hips': H=q
            else: R0=q
    C[a['name']]=dict(Q=Q,H=H-REST['hips'][0]+R0-REST['root'][0],T=T)
def warp(name,src,keys):
    """Новый клип: keys — [(время нового, фаза исходного)]."""
    c=C[src]; T=keys[-1][0]; F=int(round(T*FPS))+1; t=np.linspace(0,T,F); p=np.interp(t,[k[0] for k in keys],[k[1] for k in keys])*(len(c['Q'])-1); i=np.minimum(p.astype(int),len(c['Q'])-2); f=(p-i)[:,None]; H=c['H'][i]*(1-f)+c['H'][i+1]*f; Q=np.stack([Slerp(np.arange(len(c['Q'])),Ro.from_quat(c['Q'][:,b]))(p).as_quat() for b in range(len(BONES))],1); C[name]=dict(Q=Q,H=H,T=T)
def bend(q,b,ax,deg): # довернуть кость b (в осях родителя)
    i=BONES.index(b); q[...,i,:]=(Ro.from_rotvec(np.array(ax,float)*math.radians(deg))*Ro.from_quat(q[...,i,:].reshape(-1,4))).as_quat().reshape(q[...,i,:].shape)
def world(q):
    W=[]
    for i,k in enumerate(BONES): p=PAR.get(k); r=Ro.from_quat(q[i]); W.append(W[BONES.index(p)]*r if p in BONES else r)
    return W
def main():
    idx={}; buf=bytearray()
    for k,c in C.items():
        q=c['Q'].copy()
        for i in range(1,len(q)): q[i]*=np.where((q[i]*q[i-1]).sum(-1,keepdims=True)<0,-1,1)
        o=len(buf)//4; buf+=np.concatenate([q.reshape(len(q),-1),c['H']],1).astype('f4').tobytes(); idx[k]=[o,len(q),round(float(c['T']),4)]
    open(OUT+'/anims.bin','wb').write(buf); json.dump(dict(fps=FPS,bones=BONES,clips=idx),open(OUT+'/anims.json','w')); print(len(idx),'клипов',len(buf)//1024,'КБ')
if __name__=='__main__':
    for k in('handslot.l','handslot.r','toes.l','root'):
        i=BONES.index(k); mv=[(n,round(float(np.degrees(2*np.arccos(np.clip(np.abs((c['Q'][:,i]*c['Q'][0,i]).sum(-1)).min(),0,1)))),0)) for n,c in C.items()]; print(k,[x for x in mv if x[1]>4][:40])
    main()
