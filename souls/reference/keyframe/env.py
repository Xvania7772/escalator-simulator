"""Окружение тропы торий. venv/bin/python env.py <out.glb>. Путь идёт вверх по +Y (в Godot это -Z)."""
import bpy,sys,math,random,bmesh
import numpy as np
from mathutils import Vector,noise,Matrix
bpy.ops.wm.read_factory_settings(use_empty=True); random.seed(4); rng=np.random.default_rng(4); MATS={}
SL=.13/.46; S0=1.3
def mat(n):
    if n not in MATS: MATS[n]=bpy.data.materials.new(n)
    return MATS[n]
def nz(*p): return noise.noise(Vector(p))
def ss(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
def obj(V,F,m,name,U=None,smooth=40):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V],[],F)
    if U: 
        l=me.uv_layers.new(name='UVMap')
        for i,u in enumerate(U): l.data[i].uv=u
    me.materials.append(mat(m)); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    b=bmesh.new(); b.from_mesh(me); bmesh.ops.recalc_face_normals(b,faces=b.faces); b.to_mesh(me); b.free()
    if smooth: me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(smooth))
    return o
def loft(P,m,name,cap=True,smooth=40,us=1.0):
    P=np.asarray(P,float); R,C,_=P.shape; F=[];U=[]
    dv=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P.mean(1),axis=0),axis=1))]); Q=np.concatenate([P,P[:,:1]],1); du=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(Q[R//2],axis=0),axis=1))])
    for r in range(R-1):
        for c in range(C): F.append((r*C+c,r*C+(c+1)%C,(r+1)*C+(c+1)%C,(r+1)*C+c)); U+=[(du[c]*us,dv[r]*us),(du[c+1]*us,dv[r]*us),(du[c+1]*us,dv[r+1]*us),(du[c]*us,dv[r+1]*us)]
    if cap:
        for r in(0,R-1): F.append(tuple(r*C+c for c in range(C))); U+=[(P[r][c][0]*us,P[r][c][1]*us+P[r][c][2]*us) for c in range(C)]
    return obj(P.reshape(-1,3),F,m,name,U,smooth)
def join(os,name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in os: o.select_set(True)
    bpy.context.view_layer.objects.active=os[0]; bpy.ops.object.join(); o=bpy.context.object; o.name=name; o.data.name=name; return o
def beam(xs,sec,m,name,bend=0,yc=0,taper=0): # балка вдоль X; sec: [(y,z)]
    P=[]; L=max(abs(xs[0]),abs(xs[-1]))
    for x in xs:
        up=bend*(abs(x)/L)**2.4; P.append([Vector((x+taper*z*math.copysign(1,x)*(abs(x)/L)**8,yc+y,z+up+.004*nz(x*3,y*20,z*20))) for y,z in sec])
    return loft(P,m,name,us=.8)
def rsec(hy,z0,z1,b=.02,skew=0): return [(-hy+b,z0),(hy-b,z0),(hy,z0+b),(hy+skew,z1-b),(hy+skew-b,z1),(-hy-skew+b,z1),(-hy-skew,z1-b),(-hy,z0+b)]
# --- тории
W=1.85;H=4.15; parts=[]
for s in(1,-1):
    P=[]
    for i in range(40):
        z=i/39*H; r=.185-.022*i/39+.004*nz(z*2,s,3); cx=s*(W-.16*i/39)
        P.append([Vector((cx+math.cos(t)*(r+.004*nz(math.cos(t)*3,math.sin(t)*3,z*1.2+s*5)),math.sin(t)*(r+.004*nz(t*3,z*1.2,9)),z)) for t in np.linspace(0,math.tau,36,endpoint=False)])
    parts.append(loft(P,'torii_red','post',us=.8))
    parts.append(loft([[Vector((s*(W-.002)+math.cos(t)*r,math.sin(t)*r,z)) for t in np.linspace(0,math.tau,36,endpoint=False)] for z,r in((0,.225),(.42,.215),(.47,.205),(.48,.19))],'torii_black','nemaki',us=.8))
    parts.append(loft([[Vector((s*W+math.cos(t)*r*(1+.05*nz(t*2,z*5,s)),math.sin(t)*r*(1+.05*nz(t*2,z*5,s+4)),z)) for t in np.linspace(0,math.tau,40,endpoint=False)] for z,r in((-.25,.40),(-.02,.40),(.05,.385),(.085,.34),(.09,.2))],'stone','dai',us=.8))
xs=np.linspace(-2.35,2.35,24); parts.append(beam(xs,rsec(.075,3.20,3.47),'torii_red','nuki'))
for s in(1,-1):
    for d in(-1,1): parts.append(beam([s*(W-.125)+d*.20-.05,s*(W-.125)+d*.20+.05],rsec(.095,3.42,3.52,.01),'torii_black','wedge'))
xs=np.linspace(-2.62,2.62,48)
parts.append(beam(xs,rsec(.13,4.10,4.33,.02),'torii_red','shimaki',bend=.16,taper=.0))
xs=np.linspace(-2.88,2.88,48)
parts.append(beam(xs,[(-.20,4.33),(.20,4.33),(.235,4.36),(.25,4.47),(.02,4.585),(-.02,4.585),(-.25,4.47),(-.235,4.36)],'torii_black','kasagi',bend=.20))
parts.append(beam([-.13,.13],rsec(.07,3.46,4.12,.01),'torii_red','gaku')); parts.append(beam([-.21,.21],[(-.135,3.52),(-.09,3.52),(-.075,4.10),(-.13,4.10)],'torii_black','plaque'))
parts.append(beam([-.165,.165],[(-.142,3.565),(-.11,3.565),(-.11,4.055),(-.137,4.055)],'plaque_gold','plaque2'))
T=join(parts,'torii')
# --- симэнава с бумажными лентами
parts=[]; rope=lambda x:Vector((x,-.21,3.10-.34*(1-(x/1.62)**2)))
for k in range(3):
    P=[]
    for i in range(220):
        x=-1.62+3.24*i/219; R_=.030+.052*(1-(x/1.62)**2); a=x*15+k*math.tau/3; c=rope(x)+Vector((0,math.cos(a),math.sin(a)))*R_*.62; rr=R_*.74
        P.append([c+Vector((0,math.cos(b),math.sin(b)))*rr*(1+.05*math.sin(b*9+x*40)) for b in np.linspace(0,math.tau,16,endpoint=False)])
    parts.append(loft(P,'rope','r',us=2))
for k in range(26):
    x=rng.uniform(-1.5,1.5); p=rope(x); L=rng.uniform(.10,.30); parts.append(loft([[p+Vector((.03*q*nz(k,1,1)+math.cos(b)*.004,-.03+math.sin(b)*.004,-.06-L*q)) for b in np.linspace(0,math.tau,4,endpoint=False)] for q in(0,.5,1)],'rope','s',us=3))
for x in(-1.05,-.36,.36,1.05):
    V=[];F=[];p=rope(x)+Vector((0,-.075,-.07)); w=.085
    pts=[]; z=0; xo=0
    for j in range(5):
        a=p+Vector((xo,-.012*j,z)); h=.125; V+=[a+Vector((-w/2,0,0)),a+Vector((w/2,0,0)),a+Vector((w/2,-.018,-h)),a+Vector((-w/2,.012,-h))]; F.append((4*j,4*j+1,4*j+2,4*j+3)); z-=h*.92; xo+=.045*(1 if j%2==0 else -1)*(1)
    parts.append(obj(V,F,'paper','shide',smooth=0))
join(parts,'shimenawa')
# --- каменный фонарь
def ngon(r,n,z,rot=0,wob=0): return [Vector((math.cos(t+rot)*r*(1+wob*nz(t,z*3,2)),math.sin(t+rot)*r*(1+wob*nz(t,z*3,5)),z)) for t in np.linspace(0,math.tau,n,endpoint=False)]
parts=[loft([ngon(r,6,z) for z,r in p],'stone','b',us=.9,smooth=25) for p in(((-.2,.36),(.10,.36),(.14,.33)),((.14,.29),(.24,.28),(.29,.20)),((.98,.17),(1.06,.29),(1.13,.32),(1.17,.31)))]
parts.append(loft([ngon(r,28,z,0,.06) for z,r in((.27,.165),(.33,.145),(.62,.13),(.65,.155),(.70,.155),(.73,.13),(1.0,.145))],'stone','sh',us=.9))
for k in range(6):
    a=k/6*math.tau; c=Vector((math.cos(a)*.225,math.sin(a)*.225,0)); t=Vector((-math.sin(a),math.cos(a),0)); n=Vector((math.cos(a),math.sin(a),0))
    parts.append(loft([[c+t*u+n*v+Vector((0,0,z)) for u,v in((-.038,-.03),(.038,-.03),(.03,.025),(-.03,.025))] for z in(1.17,1.52)],'stone','p',us=.9))
    a+=math.pi/6; c=Vector((math.cos(a),math.sin(a),0))*.178; t=Vector((-math.sin(a),math.cos(a),0)); 
    for u in(-.035,.035): parts.append(loft([[c+t*(u+du)+Vector((0,0,z))+c.normalized()*dv for du,dv in((-.006,-.006),(.006,-.006),(.006,.008),(-.006,.008))] for z in(1.17,1.52)],'torii_black','bar'))
parts.append(loft([ngon(.155,6,z) for z in(1.18,1.51)],'glow','g',smooth=0))
P=[]
for z,r in((1.50,.30),(1.53,.44),(1.575,.45),(1.63,.33),(1.70,.215),(1.78,.13),(1.80,.10)):
    row=[]
    for c in range(48):
        t=c/48*math.tau; k=math.cos(((t%(math.tau/6))-math.pi/6)); hx=math.cos(math.pi/6)/k; cor=(hx-math.cos(math.pi/6))/(1-math.cos(math.pi/6)); row.append(Vector((math.cos(t)*r*hx,math.sin(t)*r*hx,z+.075*cor**2*ss(.2,.44,r))))
    P.append(row)
parts.append(loft(P,'stone','roof',us=.9)); parts.append(loft([ngon(r,20,z) for z,r in((1.79,.07),(1.83,.10),(1.86,.06),(1.90,.085),(1.96,.095),(2.02,.06),(2.07,.008))],'stone','jewel',us=.9))
join(parts,'lantern')
# --- ступени и площадка из отдельных камней
def stone(c,sz,seed,n=(7,5,4)):
    V=[];F=[];idx={}
    def vid(p):
        k=tuple(round(q,5) for q in p)
        if k not in idx:
            q=Vector(p); d=Vector((q.x*2,q.y*2,q.z*2)); e=[abs(d.x),abs(d.y),abs(d.z)]
            v=Vector((q.x*sz[0],q.y*sz[1],q.z*sz[2])); r=.035
            inner=Vector([math.copysign(max(0,abs(v[i])-0) if abs(v[i])<sz[i]/2-r else sz[i]/2-r,v[i]) for i in range(3)]); o=v-inner
            if o.length>1e-6: v=inner+o.normalized()*min(o.length,r)
            w=v+Vector(c); amp=.020; w+=Vector((nz(w.x*4,w.y*4,seed),nz(w.x*4,w.z*4,seed+3),nz(w.x*3,w.y*3,seed+7)))*amp+Vector((0,0,.010*nz(w.x*11,w.y*11,seed)-.03*max(0,1-abs(w.x)/1.0)*ss(sz[1]*.1,-sz[1]*.5,q.y*sz[1])*.6)); idx[k]=len(V); V.append(w)
        return idx[k]
    for ax in range(3):
        a,b=[i for i in range(3) if i!=ax]
        for s in(-.5,.5):
            if ax==2 and s<0: continue
            for i in range(n[a]):
                for j in range(n[b]):
                    q=[]
                    for di,dj in((0,0),(1,0),(1,1),(0,1)): p=[0,0,0]; p[ax]=s; p[a]=(i+di)/n[a]-.5; p[b]=(j+dj)/n[b]-.5; q.append(vid(p))
                    F.append(tuple(q))
    return V,F
V=[];F=[]
def add(c,sz,sd,n=(7,5,4)):
    v,f=stone(c,sz,sd,n); o=len(V); V.extend(v); F.extend(tuple(i+o for i in q) for q in f)
sd=0
for k in range(88):
    y=S0+k*.46; z=(k+1)*.13; x=-1.62; far=k>26
    while x<1.55:
        w=min(rng.uniform(.42,.95),1.62-x); 
        if 1.62-x-w<.25: w=1.62-x
        sd+=1; add((x+w/2,y+.23+rng.normal()*.012,z-.12+rng.normal()*.006),(w-.012,.51,.24),sd*1.7,(3,2,2) if far else (max(3,int(w/.07)),6,4)); x+=w
obj(V,F,'stair','stairs'); V=[];F=[]
y=-9.0
while y<S0:
    d=min(rng.uniform(.42,.80),S0-y); 
    if S0-y-d<.3: d=S0-y
    x=-1.9+rng.uniform(-.25,.1)
    while x<1.8:
        w=rng.uniform(.45,1.05); sd+=1
        if not(abs(x+w/2)>1.5 and rng.random()<.3): add((x+w/2,y+d/2,-.125+rng.normal()*.012),(w-.022,d-.022,.25),sd*1.7,(max(4,int(w/.08)),max(4,int(d/.08)),2))
        x+=w
    y+=d
obj(V,F,'stair','landing')
# --- земля
def gh(x,y):
    p=max(0,y-S0)*SL; a=abs(x); b=ss(1.5,2.3,a); e=ss(2.6,9,a)
    return p-.10+b*(.10+.07*nz(x*.9,y*.9,1))+e*(1.5+.9*nz(x*.15,y*.15,4))*(1 if y>-3 else ss(-10,-3,y))+.18*nz(x*.45,y*.45,8)*b
V=[];F=[];xs=np.concatenate([np.linspace(-40,-9,24),np.linspace(-8.7,8.7,150),np.linspace(9,40,24)]); ys=np.concatenate([np.linspace(-12,14,190),np.linspace(14.4,60,90)]); nx=len(xs)
for y in ys:
    for x in xs: V.append(Vector((x,y,gh(x,y))))
for j in range(len(ys)-1):
    for i in range(nx-1): F.append((j*nx+i,j*nx+i+1,(j+1)*nx+i+1,(j+1)*nx+i))
g_=obj(V,F,'ground','ground',smooth=180)
if g_.data.polygons[0].normal.z<0: g_.data.flip_normals()
# --- стволы кедров
for v in range(3):
    P=[]
    for i in range(70):
        q=i/69; z=-.6+26*q**1.6; r=.42*(1-.55*q)+.55*math.exp(-max(0,z+.1)*1.9); row=[]
        for t in np.linspace(0,math.tau,80,endpoint=False):
            f=1+.30*math.exp(-max(0,z)*1.1)*math.sin(t*5+v*2+.6*nz(z,v,1))+.05*nz(math.cos(t)*2.2,math.sin(t)*2.2,z*.5+v*9)+.030*nz(math.cos(t)*9,math.sin(t)*9,z*.6+v)
            row.append(Vector((math.cos(t)*r*f+.25*nz(z*.1,v,3),math.sin(t)*r*f+.25*nz(z*.1,v,7),z)))
        P.append(row)
    loft(P,'bark','trunk%d'%v,us=.55,smooth=60)
# --- ветви клёна: стволики + точки листьев
def leafmesh():
    V=[Vector((0,0,0))]; an=[-140,-95,-48,0,48,95,140]; ln=[.42,.72,.95,1.05,.95,.72,.42]; V=[Vector((0,-.05,0))]; ring=[]
    for i,(a,l) in enumerate(zip(an,ln)):
        for da,k in((-15,.42),(-7,.62),(0,1),(7,.62),(15,.42)) if True else (): 
            t=math.radians(a+da); ring.append(Vector((math.sin(t)*l*k,math.cos(t)*l*k,-.16*(l*k)**2+.05*abs(math.sin(math.radians(da*6))))))
    V+=ring; return obj([v*.055 for v in V],[(0,i,i+1) for i in range(1,len(ring))],'leaf','leaf',U=None,smooth=180)
leafmesh(); pts=[]
def branch(p,d,L,r,dep,parts,V_):
    P=[];n=9;q=Vector(p);d=Vector(d).normalized(); cs=[]
    for i in range(n):
        f=i/(n-1); cs.append((q.copy(),r*(1-.6*f))); d=(d+Vector((nz(q.x*2,q.y*2,dep*3.),nz(q.y*2,q.z*2,dep*5.),nz(q.z*2,q.x*2,dep*7.)-.05*dep))*.42).normalized(); q+=d*L/(n-1)
        if dep<3 and i>1 and rng.random()<.62:
            s=Vector((rng.normal(),rng.normal(),rng.normal()*.45)); branch(q,(d*.9+s*.75),L*rng.uniform(.42,.62),r*(1-.6*f)*.55,dep+1,parts,V_)
        if dep>=2: 
            for _ in range(2 if dep==2 else 4): V_.append(q+Vector(rng.normal(size=3))*.075)
    for c,rr in cs: P.append([c+Vector((math.cos(t)*rr,math.sin(t)*rr*.9,math.sin(t+.6)*rr*.7)) for t in np.linspace(0,math.tau,7,endpoint=False)])
    parts.append(loft(P,'twig','tw',us=1.5))
for v in range(3):
    parts=[];L_=[]; branch((0,0,0),(1,.1*(v-1),-.10),2.6,.045,0,parts,L_); join(parts,'maple%d'%v)
    me=bpy.data.meshes.new('leafpts%d'%v); me.from_pydata([tuple(p) for p in L_],[],[(i,min(i+1,len(L_)-1),min(i+2,len(L_)-1)) for i in range(0,len(L_)-2)]); me.materials.append(mat('pts')); o=bpy.data.objects.new('leafpts%d'%v,me); bpy.context.collection.objects.link(o); print('LEAFPTS',v,len(L_))
# --- колокольня на вершине
parts=[]
for x in(-1.7,1.7):
    for y in(-1.5,1.5): parts.append(loft([[Vector((x*(1-.05*z/4)+math.cos(t)*.17,y*(1-.05*z/4)+math.sin(t)*.17,z)) for t in np.linspace(0,math.tau,16,endpoint=False)] for z in(0,4.1)],'wood_dark','p'))
parts.append(loft([[Vector((a*3.0,b*2.8,z)) for a,b in((-1,-1),(1,-1),(1,1),(-1,1))] for z in(-1.4,0)],'stone','base',us=.5,smooth=20))
for y in(-1.4,1.4): parts.append(beam([-2.2,2.2],rsec(.12,3.75,4.1),'wood_dark','bm',yc=y))
parts.append(beam([-1.9,1.9],rsec(.14,3.85,4.15),'wood_dark','bm'))
P=[]; n=56
for q in np.linspace(0,1,14):
    hw=3.5*(1-q)**1.0+.02+1.25*q; hd=3.2*(1-q)+.04; z=4.05+2.5*q**1.55; row=[]
    for c in range(n):
        t=c/n*4; k=int(t); f=t-k; a=[(-1,-1),(1,-1),(1,1),(-1,1)]; p=np.array(a[k])*(1-f)+np.array(a[(k+1)%4])*f; cor=(min(abs(p[0]),abs(p[1])))**4; row.append(Vector((p[0]*hw,p[1]*hd,z+.62*cor*(1-q)**2)))
    P.append(row)
parts.append(loft([[v+Vector((0,0,-.16)) for v in P[0]]]+P,'roof','roof',us=.5)); parts.append(beam(np.linspace(-1.55,1.55,12),rsec(.16,6.42,6.86),'roof','ridge',bend=.22))
parts.append(loft([[Vector((math.cos(t)*r,math.sin(t)*r,z)) for t in np.linspace(0,math.tau,40,endpoint=False)] for z,r in((1.35,.76),(1.42,.78),(1.6,.74),(2.2,.69),(2.8,.62),(3.05,.48),(3.2,.22),(3.24,.05),(3.8,.05))],'bronze','bell'))
join(parts,'belltower')
print('TRIS',{o.name:sum(len(p.vertices)-2 for p in o.data.polygons) for o in bpy.data.objects})
bpy.ops.export_scene.gltf(filepath=sys.argv[1],export_animations=False,export_yup=True)
