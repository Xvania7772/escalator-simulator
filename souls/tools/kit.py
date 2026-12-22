"""Общий набор: сетки из numpy, драпировка ткани симуляцией Blender, запечённые тени, запись GLB со скелетом."""
import bpy,bmesh,math,json,struct,glob,os
import numpy as np
from mathutils import Vector,Matrix,noise
from mathutils.bvhtree import BVHTree
TAU=math.tau; PI=math.pi
TOOLS=os.environ.get('SOULS_TOOLS',os.path.expanduser('~/souls-tools'))
SRC=glob.glob(TOOLS+'/assets/*Skeletons*/addons/*/Characters/gltf/Skeleton_Warrior.glb')[0]
def ss(a,b,x): t=np.clip((np.asarray(x,float)-a)/(b-a),0,1); return t*t*(3-2*t)
def gs(x,s): return np.exp(-(np.asarray(x)/s)**2)
def nz(*p): return noise.noise(Vector(p))
def vnz(x,y,z):
    x,y,z=np.broadcast_arrays(x,y,z); f=noise.noise
    return np.array([f((a,b,c)) for a,b,c in zip(x.ravel().tolist(),y.ravel().tolist(),z.ravel().tolist())]).reshape(x.shape)
def lerp(a,b,t): return a+(b-a)*t
def A(*p): return np.array(p,float)
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
# ---------- сетки
def grid(P,closed=False,cap=False,us=1.0,holes=None,uv=None):
    """P[R,C,3] -> (V,faces,UV по углам). Грани — список массивов."""
    P=np.asarray(P,float); R,C,_=P.shape; cc=C if closed else C-1
    r,c=np.meshgrid(np.arange(R-1),np.arange(cc),indexing='ij'); c2=(c+1)%C
    F=np.stack([r*C+c,r*C+c2,(r+1)*C+c2,(r+1)*C+c],-1).reshape(-1,4)
    Pc=np.concatenate([P,P[:,:1]],1) if closed else P
    if uv is None:
        m=R//2; du=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(Pc[m],axis=0),axis=1))])*us
        cen=P.mean(1) if closed else P[:,C//2]; dv=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(cen,axis=0),axis=1))])*us
        G=np.stack(np.meshgrid(du,dv),-1)
    else: G=np.asarray(uv,float)
    U=np.stack([G[r,c],G[r,c+1],G[r+1,c+1],G[r+1,c]],2).reshape(-1,4,2)
    if holes is not None:
        k=~holes[:R-1,:cc].reshape(-1); F=F[k];U=U[k]
    Fs=list(map(tuple,F.tolist())); U=[tuple(x) for x in U.reshape(-1,2).tolist()]
    if cap:
        for rr,rev in((0,True),(R-1,False)):
            f=[rr*C+i for i in range(C)]; f=f[::-1] if rev else f; Fs.append(tuple(f)); q=P[rr]-P[rr].mean(0); d=np.abs(q).max(0); ax=np.argsort(-d)[:2]; U+=[(q[i%C][ax[0]]*us,q[i%C][ax[1]]*us) for i in f_mod(f,C)]
    return P.reshape(-1,3),Fs,U
def f_mod(f,C): return [i%C for i in f]
def frames(path):
    p=np.asarray(path,float); t=np.gradient(p,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9
    up=A(.13,.21,.97); a=np.cross(t[0],up); 
    if np.linalg.norm(a)<.1: a=np.cross(t[0],A(1,.2,0))
    a=a/np.linalg.norm(a) if np.linalg.norm(a)>1e-9 else A(1,0,0); AA=[a]
    for i in range(1,len(p)): # перенос без закручивания
        a=AA[-1]-t[i]*np.dot(AA[-1],t[i]); a/=np.linalg.norm(a)+1e-9; AA.append(a)
    a=np.array(AA); return p,t,a,np.cross(a,t)
def tubeP(path,r,n=8,flat=1.0):
    p,t,a,b=frames(path); q=np.linspace(0,1,len(p)); rr=np.array([r(x) for x in q]) if callable(r) else np.full(len(p),float(r)) if np.isscalar(r) else np.asarray(r)
    th=np.arange(n)/n*TAU; return p[:,None]+a[:,None]*(np.cos(th)[None,:,None]*rr[:,None,None])+b[:,None]*(np.sin(th)[None,:,None]*rr[:,None,None]*flat)
def ring(c,rx,ry,n,z=None,p=1.0,rot=0):
    t=np.arange(n)/n*TAU+rot; co,si=np.cos(t),np.sin(t); return np.stack([c[0]+rx*np.sign(co)*np.abs(co)**p,c[1]+ry*np.sign(si)*np.abs(si)**p,np.full(n,c[2] if z is None else z)],-1)
def interp(x,xs,ys):
    xs=np.asarray(xs,float); ys=np.asarray(ys,float); o=np.argsort(xs); return np.interp(x,xs[o],ys[o])
class Mesh: pass
def bmesh_obj(V,F,name='m'):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in np.asarray(V).tolist()],[],F); me.update(); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); return o
def apply(o,typ,**kw):
    bpy.context.view_layer.objects.active=o; o.select_set(True); m=o.modifiers.new('m',typ)
    for k,v in kw.items(): setattr(m,k,v)
    bpy.ops.object.modifier_apply(modifier=m.name)
class Part:
    """Кусок модели: вершины по углам (позиция, нормаль, uv), материал."""
    def __init__(s,V,F,U,mat,solid=0,bevel=0,smooth=50,fix=False,offset=0,segs=1,out=True):
        o=bmesh_obj(V,F); me=o.data; l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',np.asarray(U,'f').ravel())
        if solid: apply(o,'SOLIDIFY',thickness=solid,offset=offset)
        me=o.data; b=bmesh.new(); b.from_mesh(me)
        if fix or solid or all(e.is_manifold for e in b.edges): bmesh.ops.recalc_face_normals(b,faces=b.faces)
        elif out: # открытая труба или полотно: лицом наружу от своей оси
            c=np.mean([v.co for v in b.verts],0) if out is True else np.array(out); t=sum(f.normal.dot(f.calc_center_median()-Vector(c))*f.calc_area() for f in b.faces)
            if t<0: bmesh.ops.reverse_faces(b,faces=b.faces)
        b.to_mesh(me); b.free()
        if bevel: apply(o,'BEVEL',width=bevel,segments=segs,limit_method='ANGLE',angle_limit=math.radians(40))
        me=o.data
        if smooth: me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(smooth))
        me.calc_loop_triangles(); nL=len(me.loops); vi=np.empty(nL,'i'); me.loops.foreach_get('vertex_index',vi); co=np.empty(len(me.vertices)*3,'f'); me.vertices.foreach_get('co',co); co=co.reshape(-1,3)
        nr=np.empty(nL*3,'f'); me.corner_normals.foreach_get('vector',nr); uv=np.empty(nL*2,'f'); me.uv_layers[0].data.foreach_get('uv',uv); tr=np.empty(len(me.loop_triangles)*3,'i'); me.loop_triangles.foreach_get('loops',tr)
        K=np.concatenate([co[vi],nr.reshape(-1,3),uv.reshape(-1,2)],1); key=np.round(K*np.array([20000]*3+[200]*3+[8000]*2)).astype('i8'); _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True)
        K=K[ix]; s.P=K[:,:3].astype(float); s.N=K[:,3:6].astype(float); s.U=K[:,6:8]; s.T=inv.reshape(-1)[tr].reshape(-1,3); s.mat=mat
        s.T=s.T[(s.T[:,0]!=s.T[:,1])&(s.T[:,1]!=s.T[:,2])&(s.T[:,0]!=s.T[:,2])]
        s.C=np.ones((len(s.P),4)); s.W=None; me_=o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me_)
def merge(parts):
    o=0;T=[]
    for p in parts: T.append(p.T+o); o+=len(p.P)
    return np.concatenate([p.P for p in parts]),np.concatenate(T)
def bake_ao(parts,rays=26,dist=.35,extra=None,ground=True,power=1.0):
    """Тени в щелях (COLOR.r) и износ кромок (COLOR.g)."""
    V,T=merge(parts); VV=V;TT=T
    if extra: VV=np.concatenate([V,extra[0]]); TT=np.concatenate([T,extra[1]+len(V)])
    if ground: k=len(VV); VV=np.concatenate([VV,[[-9,-9,0],[9,-9,0],[9,9,0],[-9,9,0]]]); TT=np.concatenate([TT,[[k,k+1,k+2],[k,k+2,k+3]]])
    B=BVHTree.FromPolygons(VV.tolist(),TT.tolist()); g=(1+5**.5)/2; i=np.arange(rays); z=1-(i+.5)/rays; r=np.sqrt(1-z*z); D=np.stack([np.cos(TAU*i/g)*r,np.sin(TAU*i/g)*r,z],-1); z2=np.sqrt(z); D=np.stack([D[:,0]/np.maximum(r,1e-6)*np.sqrt(1-z2**2),D[:,1]/np.maximum(r,1e-6)*np.sqrt(1-z2**2),z2],-1)
    N=np.concatenate([p.N for p in parts]); key=np.round(V*400).astype('i8'); kn=np.round(N*2).astype('i8'); _,ix,inv=np.unique(np.concatenate([key,kn],1),axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1)
    ray=B.ray_cast
    def work(js):
        o=np.empty(len(js),'f')
        for i,k in enumerate(js):
            n=N[k]; t=np.cross(n,(0,0,1) if abs(n[2])<.9 else (1,0,0)); t/=np.linalg.norm(t)+1e-9; b=np.cross(n,t); W=D@np.stack([t,b,n]); p_=(V[k]+n*.002).tolist(); h=0.; p_[2]=max(p_[2],.012) if ground and n[2]>.35 else p_[2] # верх у самой земли не считать закопанным
            for d in W.tolist():
                q=ray(p_,d,dist)[3]
                if q is not None: h+=1-(q/dist)*.7
            o[i]=max(0,1-h/rays)
        return o
    if len(ix)<4000: out=work(ix)
    else: # лучи считаем в четырёх процессах
        import tempfile; ch=np.array_split(ix,4); fs=[tempfile.mktemp() for _ in ch]; pid=[]
        for c,f in zip(ch,fs):
            q=os.fork()
            if q==0:
                try: work(c).tofile(f)
                finally: os._exit(0)
            pid.append(q)
        for q in pid: os.waitpid(q,0)
        out=np.concatenate([np.fromfile(f,'f') for f in fs]); [os.remove(f) for f in fs]
    ao=out[inv]**power; o=0
    for p in parts:
        n=len(p.P); p.C[:,0]=ao[o:o+n]; o+=n
        # выпуклость кромок: насколько соседи лежат ниже касательной плоскости
        E=np.concatenate([p.T[:,[0,1]],p.T[:,[1,2]],p.T[:,[2,0]]]); E=np.concatenate([E,E[:,::-1]]); k=np.round(p.P*20000).astype('i8'); _,ix2,iv=np.unique(k,axis=0,return_index=True,return_inverse=True); iv=iv.reshape(-1)
        m=len(ix2); Nn=np.zeros((m,3)); np.add.at(Nn,iv,p.N); Nn/=np.linalg.norm(Nn,axis=1,keepdims=True)+1e-9; Pn=p.P[ix2]; e=np.stack([iv[E[:,0]],iv[E[:,1]]],1); e=e[e[:,0]!=e[:,1]]; d=Pn[e[:,1]]-Pn[e[:,0]]; l=np.linalg.norm(d,axis=1)+1e-9; cu=-(d*Nn[e[:,0]]).sum(1)/l; acc=np.zeros(m); cnt=np.zeros(m); np.add.at(acc,e[:,0],cu); np.add.at(cnt,e[:,0],1); p.C[:,1]=np.clip((acc/np.maximum(cnt,1))[iv]*1.6,0,1)
# ---------- ткань
def drape(P,pin,col,frames=60,closed=False,mass=.35,stiff=12,bend=.6,holes=None,quality=8,dist=.006,selfc=False,shrink=0,goals=None,air=1.0,press=0,wind=None):
    """Роняет сетку P[R,C] на коллайдеры col=[(V,T)]. pin[R,C] 0..1. goals(P0,f)->P целевые позиции закреплённых точек по кадрам."""
    import hashlib,tempfile
    h=hashlib.md5()
    for x in [P,pin,goals]+[y for c in col for y in c]: h.update(np.round(np.asarray(x if x is not None else [0],float),5).tobytes())
    h.update(repr((frames,closed,mass,stiff,bend,quality,dist,selfc,shrink,air,press,wind,None if holes is None else holes.sum())).encode()); cf=tempfile.gettempdir()+'/drape_'+h.hexdigest()+'.npy'
    if os.path.exists(cf): return np.load(cf)
    sc=bpy.context.scene; R,C,_=np.asarray(P).shape; V,F,U=grid(P,closed,holes=holes); o=bmesh_obj(V,F,'cloth'); g=o.vertex_groups.new(name='pin'); pn=np.asarray(pin,float).reshape(-1)
    for i in np.nonzero(pn>0)[0]: g.add([int(i)],float(pn[i]),'REPLACE')
    cs=[]
    for v,t in col:
        c=bmesh_obj(v,[tuple(x) for x in np.asarray(t).tolist()],'col'); m=c.modifiers.new('c','COLLISION'); c.collision.thickness_outer=dist; c.collision.thickness_inner=.02; c.collision.cloth_friction=8; cs.append(c)
    if goals is not None: # движение закреплённых точек через ключи формы
        o.shape_key_add(name='b'); k=o.shape_key_add(name='t'); G=np.asarray(goals,float).reshape(-1,3); k.data.foreach_set('co',G.astype('f').ravel()); k.value=0; k.keyframe_insert('value',frame=1); k.value=1; k.keyframe_insert('value',frame=int(frames*.45))
    m=o.modifiers.new('cl','CLOTH'); s=m.settings; s.quality=quality; s.mass=mass; s.tension_stiffness=stiff; s.compression_stiffness=stiff; s.shear_stiffness=stiff*.5; s.bending_stiffness=bend; s.air_damping=air; s.tension_damping=8; s.compression_damping=8; s.shear_damping=8; s.bending_damping=.8; s.vertex_group_mass='pin'; s.pin_stiffness=1; s.shrink_min=shrink
    if press: s.use_pressure=True; s.uniform_pressure_force=press
    m.collision_settings.distance_min=dist; m.collision_settings.collision_quality=2; m.collision_settings.use_self_collision=selfc; m.collision_settings.self_distance_min=.006; m.point_cache.frame_start=1; m.point_cache.frame_end=frames
    fo=None
    if wind is not None:
        bpy.ops.object.effector_add(type='WIND'); fo=bpy.context.object; fo.rotation_euler=wind[0]; fo.field.strength=wind[1]; fo.field.noise=wind[2]; fo.field.seed=3
    sc.frame_start=1; sc.frame_end=frames
    for f in range(1,frames+1): sc.frame_set(f)
    dg=bpy.context.evaluated_depsgraph_get(); e=o.evaluated_get(dg); me=e.to_mesh(); q=np.empty(len(me.vertices)*3,'f'); me.vertices.foreach_get('co',q); e.to_mesh_clear()
    for c in cs+[o]+([fo] if fo else []): bpy.data.objects.remove(c)
    np.save(cf,q.reshape(R,C,3).astype(float)); return np.load(cf)
def smooth_grid(P,it=1,closed=False,keep=None):
    for _ in range(it):
        Q=P.copy(); a=np.roll(P,1,1);b=np.roll(P,-1,1)
        if not closed: a[:,0]=P[:,0]; b[:,-1]=P[:,-1]
        u=np.concatenate([P[:1],P[:-1]]); d=np.concatenate([P[1:],P[-1:]]); Q=P*.5+(a+b+u+d)*.125
        P=Q if keep is None else np.where(keep[...,None],P,Q)
    return P
# ---------- GLB
QY=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
class GLB:
    def __init__(s): s.b=bytearray(); s.j={'asset':{'version':'2.0','generator':'kit.py'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'accessors':[],'bufferViews':[],'materials':[],'buffers':[{}]}; s.m={}
    def acc(s,a,ct,ty,tgt=None,mm=False,norm=False):
        a=np.ascontiguousarray(a); 
        while len(s.b)%4: s.b.append(0)
        v={'buffer':0,'byteOffset':len(s.b),'byteLength':a.nbytes}
        if tgt: v['target']=tgt
        s.b+=a.tobytes(); s.j['bufferViews'].append(v); x={'bufferView':len(s.j['bufferViews'])-1,'componentType':ct,'count':len(a) if a.ndim>1 or ty=='SCALAR' else 1,'type':ty}
        if mm: x['min']=[float(q) for q in np.atleast_1d(a.min(0))]; x['max']=[float(q) for q in np.atleast_1d(a.max(0))]
        if norm: x['normalized']=True
        s.j['accessors'].append(x); return len(s.j['accessors'])-1
    def mat(s,n):
        if n not in s.m: s.m[n]=len(s.j['materials']); s.j['materials'].append({'name':n,'doubleSided':True})
        return s.m[n]
    def mesh(s,name,parts,skin=None,loc=None,parent=None):
        """Части с одинаковым материалом сливаются в одну поверхность."""
        pr=[]; by={}
        for p in parts: by.setdefault(p.mat,[]).append(p)
        for m,ps in by.items():
            P=np.concatenate([p.P for p in ps]); N=np.concatenate([p.N for p in ps]); N=N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-9); U=np.concatenate([p.U for p in ps]).copy(); U[:,1]=1-U[:,1]; C=np.concatenate([p.C for p in ps]); o=0;T=[]
            for p in ps: T.append(p.T+o); o+=len(p.P)
            T=np.concatenate(T); yu=lambda a:np.stack([a[:,0],a[:,2],-a[:,1]],-1).astype('f'); at={'POSITION':s.acc(yu(P),5126,'VEC3',34962,True),'NORMAL':s.acc(yu(N),5126,'VEC3',34962),'TEXCOORD_0':s.acc(U.astype('f'),5126,'VEC2',34962),'COLOR_0':s.acc((np.clip(C,0,1)*255).round().astype('u1'),5121,'VEC4',34962,norm=True)}
            if skin is not None: J=np.concatenate([p.J for p in ps]); W=np.concatenate([p.JW for p in ps]); at['JOINTS_0']=s.acc(J.astype('u2'),5123,'VEC4',34962); at['WEIGHTS_0']=s.acc(W.astype('f'),5126,'VEC4',34962)
            pr.append({'attributes':at,'indices':s.acc(T.reshape(-1).astype('u4'),5125,'SCALAR',34963),'material':s.mat(m)})
        s.j['meshes'].append({'name':name,'primitives':pr}); n={'name':name,'mesh':len(s.j['meshes'])-1}
        if skin is not None: n['skin']=skin
        if loc is not None: n['translation']=[loc[0],loc[2],-loc[1]]
        s.j['nodes'].append(n); i=len(s.j['nodes'])-1; s.j['scenes'][0]['nodes'].append(i); return i
    def save(s,f):
        while len(s.b)%4: s.b.append(0)
        s.j['buffers'][0]['byteLength']=len(s.b); j=json.dumps(s.j,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
        open(f,'wb').write(struct.pack('<4sII',b'glTF',2,12+8+len(j)+8+len(s.b))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(s.b),b'BIN\0')+bytes(s.b))
def tris(parts): return sum(len(p.T) for p in parts)
