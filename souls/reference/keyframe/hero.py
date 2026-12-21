"""Безымянный: странник в соломенной шляпе. venv/bin/python hero.py <Knight.glb> <katana.gltf> <out.glb> [клипы через запятую]"""
import bpy,sys,os,math,random
import numpy as np
from mathutils import Vector,noise
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rig import retarget
src,kat,out=sys.argv[1:4]; keep=sys.argv[4].split(',') if len(sys.argv)>4 else None
arm,N=retarget(src,keep); random.seed(7); rng=np.random.default_rng(7)
MATS={}; PARTS=[]
def mat(n):
    if n not in MATS: MATS[n]=bpy.data.materials.new(n)
    return MATS[n]
def ss(a,b,x):
    t=min(1,max(0,(x-a)/(b-a))) if a!=b else float(x>b); return t*t*(3-2*t)
def nz(*p): return noise.noise(Vector(p))
def finish(me,m,w,wind=None,solid=0,smooth=True,name='p'):
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); me.materials.append(mat(m))
    if solid:
        bpy.context.view_layer.objects.active=o; s=o.modifiers.new('s','SOLIDIFY'); s.thickness=solid; s.offset=0
        bpy.ops.object.modifier_apply(modifier='s')
    me=o.data
    if smooth: me.shade_smooth()
    if smooth: me.set_sharp_from_angle(angle=math.radians(50))
    gs={}
    for v in me.vertices:
        d=w(v.co) if callable(w) else {w:1}; t=sum(d.values())
        for b,x in d.items():
            if x>.001:
                if b not in gs: gs[b]=o.vertex_groups.new(name=b)
                gs[b].add([v.index],x/t,'REPLACE')
    u2=me.uv_layers.new(name='wind'); vals=[wind(v.co) if wind else 0 for v in me.vertices]
    for l in me.loops: u2.data[l.index].uv=(vals[l.vertex_index],0)
    PARTS.append(o); return o
def grid(P,m,w,closed=False,cap=False,solid=0,uv=None,wind=None,holes=None,uvs=1.0,name='g'):
    P=np.asarray(P,float); R,C,_=P.shape; V=[tuple(p) for p in P.reshape(-1,3)]
    F=[];U=[]
    cc=C if closed else C-1
    Pc=np.concatenate([P,P[:,:1]],1) if closed else P
    du=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(Pc[R//2],axis=0),axis=1))]); dv=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P.mean(1) if closed else P[:,C//2],axis=0),axis=1))])
    for r in range(R-1):
        for c in range(cc):
            if holes and holes(r,c): continue
            c2=(c+1)%C; F.append((r*C+c,r*C+c2,(r+1)*C+c2,(r+1)*C+c))
            if uv: U+=[uv(r,c),uv(r,c+1),uv(r+1,c+1),uv(r+1,c)]
            else: U+=[(du[c]*uvs,dv[r]*uvs),(du[c+1]*uvs,dv[r]*uvs),(du[c+1]*uvs,dv[r+1]*uvs),(du[c]*uvs,dv[r+1]*uvs)]
    if cap and closed:
        for r,rev in((0,True),(R-1,False)):
            f=[r*C+c for c in range(C)]; f=f[::-1] if rev else f; F.append(tuple(f)); U+=[(P[r][i%C][0],P[r][i%C][1]) for i in range(C)]
    me=bpy.data.meshes.new(name); me.from_pydata(V,[],F); ul=me.uv_layers.new(name='UVMap')
    for i,x in enumerate(U): ul.data[i].uv=x
    me.update()
    import bmesh
    b=bmesh.new(); b.from_mesh(me)
    lone=[v for v in b.verts if not v.link_faces]; bmesh.ops.delete(b,geom=lone,context='VERTS')
    if closed: bmesh.ops.recalc_face_normals(b,faces=b.faces)
    b.to_mesh(me); b.free()
    return finish(me,m,w,wind,solid,name=name)
def tube(path,r,m,w,n=8,wind=None,uvs=1.0,flat=1.0):
    path=[Vector(p) for p in path]; P=[]; up=Vector((.13,.21,.97)).normalized()
    for i,p in enumerate(path):
        t=(path[min(i+1,len(path)-1)]-path[max(i-1,0)]).normalized(); a=t.cross(up)
        if a.length<.05: a=t.cross(Vector((1,0,0)))
        a.normalize(); b=a.cross(t); rr=r(i/(len(path)-1)) if callable(r) else r
        P.append([p+a*math.cos(k/n*math.tau)*rr+b*math.sin(k/n*math.tau)*rr*flat for k in range(n)])
    return grid(P,m,w,True,True,wind=wind,uvs=uvs)
def tubes(items,m,w,n=4,wind=None,flat=.4,uvs=4,name='strands'):
    V=[];F=[];U=[]; up=Vector((.13,.21,.97)).normalized()
    for path,r in items:
        path=[Vector(p) for p in path]; L=len(path); o=len(V); d=0
        for i,p in enumerate(path):
            t=(path[min(i+1,L-1)]-path[max(i-1,0)]).normalized(); a=t.cross(up)
            if a.length<.08: a=t.cross(Vector((1,.2,0)))
            a.normalize(); b=a.cross(t); rr=r(i/(L-1)) if callable(r) else r
            V+=[p+a*math.cos(k/n*math.tau)*rr+b*math.sin(k/n*math.tau)*rr*flat for k in range(n)]
            if i:
                q=(p-path[i-1]).length
                for k in range(n):
                    k2=(k+1)%n; F.append((o+(i-1)*n+k,o+i*n+k,o+i*n+k2,o+(i-1)*n+k2)); x=o*.013
                    U+=[(x+k*.02,d*uvs),(x+k*.02,(d+q)*uvs),(x+k*.02+.02,(d+q)*uvs),(x+k*.02+.02,d*uvs)]
                d+=q
        F.append(tuple(o+k for k in range(n))[::-1]); U+=[(0,0)]*n; F.append(tuple(o+(L-1)*n+k for k in range(n))); U+=[(0,0)]*n
    me=bpy.data.meshes.new(name); me.from_pydata(V,[],F); ul=me.uv_layers.new(name='UVMap')
    for i,x in enumerate(U): ul.data[i].uv=x
    me.update(); return finish(me,m,w,wind,0,name=name)
def ell(cx,cy,z,rx,ry,th,p=1.0):
    c,s=math.cos(th),math.sin(th); return Vector((cx+rx*math.copysign(abs(c)**p,c),cy+ry*math.copysign(abs(s)**p,s),z))
def lamellar(path,down,rows,nlac,m,w,step=.052,h=.066,cord='cord',seg=None,taper=0,edge=True):
    """Сплошные ряды: зубчатый верх, выгнутая пластина, окантовка снизу, парная шнуровка."""
    C=(seg or nlac*5)+1; laces=[]; rims=[]
    for r in range(rows):
        P=[]; k=1+taper*r
        for j in range(8):
            q=j/7; row=[]
            for c in range(C):
                t=.5+(c/(C-1)-.5)*k; p,n=path(t,r); d=down(t)
                sc=.0045*abs(math.sin(c/(C-1)*nlac*math.pi))**.5 if j==0 else 0
                bulge=.0065*math.sin(q*math.pi)+.006*q; dent=.003*nz(t*9,r*2.3,q*1.5)+.002*nz(t*31,r*1.7,q*3)
                row.append(p+d*(r*step+q*h-sc)+n*(bulge+dent+.002*(r%2)))
            P.append(row)
        grid(P,m,w,solid=.0045,uvs=2.2)
        if edge: rims.append(([Vector(v) for v in P[-1]],.0034))
        for c in range(nlac):
            t0=.5+((c+.5)/nlac-.5)*k
            for dt in(-1,1):
                p,n=path(t0,r); p2,_=path(min(1,t0+.01),r); tv=(p2-p).normalized(); d=down(t0); pp=p+tv*dt*.0062
                if rng.random()<.06: continue
                a=pp+d*(r*step+h*.52); b=pp+d*(r*step+h*(1.20 if r<rows-1 else .92)); o=n*.0125
                laces.append(([a+n*.004,a+o+d*.004,(a+b)/2+o*1.18+tv*.002*rng.normal(),b+o*1.1-d*.004,b+n*.003],.0040))
    tubes(laces,cord,w,6,flat=.6,uvs=6); 
    if rims: tubes(rims,'edge',w,5,flat=.9)
Z=Vector((0,0,1)); X=Vector((1,0,0))
def side(b,x): return b+('.l' if x>0 else '.r')
def wt(p): # торс
    a=ss(.93,1.08,p.z); b=ss(1.26,1.40,p.z); return {'hips':1-a,'spine':a*(1-b),'chest':a*b}
# ---------- ноги
kz=N['lowerleg.l'].z
for s in(1,-1):
    x0=N['upperleg.l'].x
    def wl(p,s=s):
        a=ss(kz-.09,kz+.09,p.z); h=ss(.80,.98,p.z)*.85; return {side('lowerleg',s):1-a,side('upperleg',s):a*(1-h),'hips':a*h}
    prof=[(.99,.112,.128),(.93,.118,.134),(.84,.118,.132),(.72,.114,.128),(.60,.112,.126),(.50,.114,.130),(.42,.116,.132),(.365,.108,.120),(.335,.078,.084),(.318,.066,.070)]
    zs=[p[0] for p in prof][::-1]; P=[]
    for i in range(56):
        q=i/55; z=.99-(.99-.318)*q; rx=np.interp(z,zs,[p[1] for p in prof][::-1]); ry=np.interp(z,zs,[p[2] for p in prof][::-1]); row=[]
        for c in range(96):
            th=c/96*math.tau; am=.016*math.sin(math.pi*min(1,q*1.05))**.7
            f=am*(.95*(1-2*abs(math.sin(th*4+2.2*nz(q*2.2,s,1)+s))**.7)+math.sin(th*15+q*5)*.30)+.030*nz(math.cos(th)*1.6,math.sin(th)*1.6,z*7+s*9)*math.sin(math.pi*q)
            f+=.012*max(0,math.sin((z-.33)*70+2*math.sin(th*2+s)))*ss(.62,.42,z)*ss(.33,.40,z)
            row.append(ell(s*(x0+.014*math.sin(math.pi*q)),-.012-.012*q,z,rx+f,ry+f,th))
        P.append(row)
    grid(P,'hakama',wl,True,uvs=2.2,name='hakama')
    fz=N['foot.l'].z; ank=N['foot.l']
    c0=lambda z:Vector((s*x0,np.interp(z,[.08,.35],[ank.y-.004,-.012]),z))
    P=[[c0(z)+Vector((math.cos(t)*r,math.sin(t)*r*1.08+(.012*math.sin(t) if t<math.pi else 0)*0,0)) for t in np.linspace(0,math.tau,28,endpoint=False)] for z,r in[(.36,.060),(.31,.063),(.26,.062),(.20,.055),(.14,.046),(.10,.043),(.075,.044)]]
    ll=side('lowerleg',s); grid(P,'wrap',ll,True,uvs=2.5)
    for k in range(9):
        z0=.33-k*.026; r=np.interp(z0,[.08,.14,.2,.26,.36],[.045,.047,.056,.063,.063])
        tube([c0(z0+.012*math.sin(t+k))+Vector((math.cos(t)*(r+.002),math.sin(t)*(r+.002)*1.08,0)) for t in np.linspace(0,math.tau*1.02,26)],.0085,'wrap',ll,6,flat=.45 if 0 else 1,uvs=3)
    for k in range(5):
        a=-math.pi/2+(k-2)*.42; L=[]
        for z in(.345,.30,.24,.18,.135):
            r=np.interp(z,[.08,.14,.2,.26,.36],[.05,.052,.062,.069,.069])+.010; L.append(c0(z)+Vector((math.cos(a)*r,math.sin(a)*r*1.08,0)))
        tube(L,lambda q:.013*(1-.35*abs(q-.45)),'lacquer',ll,8,uvs=2)
    for z in(.31,.205):
        r=np.interp(z,[.08,.14,.2,.26,.36],[.05,.052,.062,.069,.069])+.021
        tube([c0(z)+Vector((math.cos(t)*r,math.sin(t)*r*1.05,0)) for t in np.linspace(0,math.tau,24)],.004,'cord',ll,6,uvs=4)
    def wf(p,s=s):
        a=ss(-.05,-.10,p.y); return {side('foot',s):1-a,side('toes',s):a}
    cx=s*x0; P=[]
    for y,hw,h,zc in[(.112,.012,.02,.045),(.105,.028,.035,.048),(.08,.037,.05,.056),(.045,.039,.062,.064),(.0,.038,.052,.058),(-.05,.042,.040,.046),(-.10,.046,.030,.036),(-.14,.043,.024,.030),(-.165,.030,.017,.026),(-.172,.010,.008,.024)]:
        P.append([Vector((cx+s*.006*(y<-.02)+math.cos(t)*hw,y,max(.013,zc+math.sin(t)*h))) for t in np.linspace(0,math.tau,24,endpoint=False)])
    grid(P,'wrap',wf,True,True,uvs=3)
    P=[]
    for z in(-.008,.004,.014):
        P.append([Vector((cx+s*.004+math.cos(t)*(.050+.004*(z==.004)),-.030+math.sin(t)*(.152),z+.004*nz(t*5,z*40,s))) for t in np.linspace(0,math.tau,48,endpoint=False)])
    grid(P,'straw',wf,True,True,uvs=4)
    for yy,rr in((-.075,.050),(-.02,.052),(.035,.058)):
        tube([Vector((cx+math.cos(t)*.047,yy+.02*math.cos(2*t),.012+math.sin(t)*rr*1.25)) for t in np.linspace(0,math.pi,16)],.005,'straw',wf,6,uvs=6)
# ---------- таз и торс
P=[]
for i in range(16):
    z=1.08-.24*i/15; q=i/15
    P.append([ell(0,0,z,.158+.035*q+.006*math.sin(t*11+z*30),.122+.026*q+.006*math.sin(t*9),t,.92) for t in np.linspace(0,math.tau,72,endpoint=False)])
grid(P,'hakama',lambda p:{'hips':1-.25*ss(.95,.84,p.z),side('upperleg',p.x):.25*ss(.95,.84,p.z)},True,uvs=2.2)
P=[]
for i in range(30):
    z=1.0+.53*i/29; q=i/29
    rx=np.interp(z,[1.0,1.15,1.32,1.42,1.47,1.50,1.53],[.150,.152,.172,.176,.135,.082,.066]); ry=np.interp(z,[1.0,1.15,1.32,1.42,1.47,1.5,1.53],[.112,.115,.126,.118,.098,.076,.064])
    P.append([ell(0,.004,z,rx+.004*nz(t*3,z*9,2),ry+.005*nz(t*3,z*9,4),t,.95) for t in np.linspace(0,math.tau,72,endpoint=False)])
grid(P,'kimono',wt,True,uvs=2.5)
for s,o in((1,.0),(-1,.008)): # запах ворота
    P=[]
    for i in range(22):
        q=i/21; a=Vector((s*.066,.02,1.535)).lerp(Vector((-s*.045,-.128,1.31)),q); a.y=np.interp(q,[0,.18,.4,1],[.02,-.055,-.108,-.136])-o; a.x=np.interp(q,[0,.2,.5,1],[s*.066,s*.060,s*.030,-s*.05])
        d=Vector((s*.034,.004+.006*q,.010)); P.append([a-d*.5,a-d*.2-Vector((0,.006,0)),a+d*.2-Vector((0,.006,0)),a+d*.5])
    grid(P,'collar',wt,solid=.007,uvs=3)
# ---------- рукава, наручи, кисти
ua,la,wr,hd=N['upperarm.l'],N['lowerarm.l'],N['wrist.l'],N['hand.l']; zA=ua.z
for s in(1,-1):
    def wa(p,s=s):
        x=p.x*s; a=ss(.10,.24,x); b=ss(la.x-.07,la.x+.07,x); return {'chest':1-a,side('upperarm',s):a*(1-b),side('lowerarm',s):a*b}
    P=[];n=80
    for i in range(44):
        q=i/43; x=.10+q*(.60-.10); r=np.interp(x,[.10,.2,.35,.5,.60],[.090,.080,.078,.098,.112]); dr=np.interp(x,[.1,.3,.45,.60],[0,.012,.045,.085]); row=[]
        for c in range(n):
            t=c/n*math.tau; f=.007*math.sin(x*62+3*math.sin(t))*ss(.12,.3,x)+.016*nz(x*9,math.cos(t)*1.5,math.sin(t)*1.5+s*7)+.006*math.sin(t*8+x*12)*q
            rag=(.02*nz(t*4,s,3)+.018*nz(t*13,s,8))*(q**8)
            row.append(Vector((s*(x+rag),.004+math.cos(t)*(r*.86+f),zA+.002+math.sin(t)*(r+f)-(dr*max(0,-math.sin(t))))))
        P.append(row)
    grid(P,'kimono',wa,True,solid=.005,uvs=2.5)
    lb=side('lowerarm',s)
    P=[[Vector((s*x,.004+math.cos(t)*r,zA+math.sin(t)*r)) for t in np.linspace(0,math.tau,24,endpoint=False)] for x,r in[(.44,.050),(.50,.052),(.58,.049),(.66,.041),(.73,.034),(.765,.033)]]
    grid(P,'glove',lb,True,uvs=3)
    for k in range(7):
        a=math.pi/2+(k-3)*.46
        tube([Vector((s*x,.004+math.cos(a)*r,zA+math.sin(a)*r)) for x,r in[(.52,.058),(.58,.056),(.65,.049),(.72,.041)]],.0085,'steel',lb,8,uvs=3)
    for x,r in((.545,.066),(.625,.061),(.70,.052)):
        tube([Vector((s*x,.004+math.cos(t)*r,zA+math.sin(t)*r)) for t in np.linspace(0,math.tau,24)],.0045,'cord',lb,6,uvs=4)
    hb=side('hand',s); hx=wr.x+.004
    def hp(x,y,z): return Vector((s*(hx+x),y,zA+z))
    P=[]
    for x,wy,wz in[(0,.030,.026),(.02,.036,.024),(.05,.043,.022),(.078,.044,.020),(.092,.040,.015)]:
        P.append([hp(x,math.cos(t)*wy,math.sin(t)*wz) for t in np.linspace(0,math.tau,18,endpoint=False)])
    grid(P,'glove',hb,True,True,uvs=4)
    # пальцы сомкнуты на рукояти, идущей вдоль Y
    for k in range(4):
        y=-.034+k*.0225; r0=.0105-.0007*abs(k-1.2); pts=[]
        for j in range(12):
            a=math.radians(95-j*24); R=.027; pts.append(hp(.082+math.cos(a)*R,y,-.018-.006+math.sin(a)*R))
        tube(pts,lambda q,r0=r0:r0*(1-.22*q),'glove',hb,14,uvs=6)
    tube([hp(.02,-.036,-.004),hp(.04,-.050,-.016),hp(.062,-.050,-.034),hp(.084,-.044,-.046)],lambda q:.0125*(1-.25*q),'glove',hb,9,uvs=6)
    P=[[hp(x,y,.026+.006*(1-(y/.045)**2)-.10*max(0,x-.05)**1.5) for y in np.linspace(-.032,.032,9)] for x in np.linspace(.0,.062,8)]
    grid(P,'lacquer',hb,solid=.005,uvs=3)
# ---------- кираса, юбка из пластин, наплечник
def chest(t,r):
    a=t*math.tau+math.pi/2; bw=.010*math.sin(min(1,r/3.5)*math.pi)*max(0,-math.sin(a)); e=ell(0,.004,1.345,.202-.0070*r,.152-.0045*r+bw,a,.9); n=Vector((math.cos(a)*.75,math.sin(a),0)).normalized(); return e,n
lamellar(chest,lambda t:-Z,7,24,'lacquer',lambda p:{'spine':1-ss(1.28,1.38,p.z),'chest':ss(1.28,1.38,p.z)},step=.047,h=.060,seg=120)
P=[]
for z,k in((1.435,.115),(1.40,.135),(1.345,.150),(1.325,.152)):
    P.append([Vector((x,-math.sqrt(max(0,1-(x/.20)**2))*k-.008,z-.10*x*x*0)) for x in np.linspace(-k*.98,k*.98,24)])
grid(P,'lacquer','chest',solid=.008,uvs=2)
P=[[Vector((-p[c].x,.02-p[c].y*.92,p[c].z)) for c in range(24)] for p in P]; grid(P,'lacquer','chest',solid=.008,uvs=2)
for s in(1,-1):
    P=[]
    for q in np.linspace(0,1,14):
        a=math.pi*q; c=Vector((s*(.112+.012*math.sin(a)),-math.cos(a)*.132,1.415+.092*math.sin(a)**.8)); P.append([c+Vector((dx,0,-abs(dx)*.12)) for dx in(-.026,-.013,0,.013,.026)])
    grid(P,'lacquer','chest',solid=.007,uvs=2)
for a0,a1 in((-1.5708-.42,-1.5708+.42),(-1.0,-.38),(-math.pi+.38,-math.pi+1.0),(-.28,.42),(math.pi-.42,math.pi+.28),(.62,1.42),(math.pi-1.42,math.pi-.62)):
    def sk(t,r,a0=a0,a1=a1):
        a=a0+(a1-a0)*t; n=Vector((math.cos(a),math.sin(a),0)); return ell(0,0,.985,.232+.012*r,.172+.012*r,a),n
    lamellar(sk,lambda t:-Z,5,5 if a1-a0>.7 else 4,'lacquer',lambda p:{'hips':1-.62*ss(.98,.78,p.z),side('upperleg',p.x):.62*ss(.98,.78,p.z)*(.5+.5*min(1,abs(p.x)/.06))},step=.054,h=.068,taper=.035)
for s in(1,-1):
    def sode(t,r,s=s): # при опущенной руке пластина закрывает плечо снаружи
        y=-.150+.300*t; a=(t-.5)*1.7; return Vector((s*.118,y,zA+.118+.020*math.cos(a*2)-.040*abs(2*t-1)**2)),Vector((0,math.sin(a)*.55,1)).normalized()
    lamellar(sode,lambda t,s=s:Vector((s,0,-.10)).normalized(),6 if s>0 else 5,6,'lacquer',lambda p,s=s:{'chest':1-ss(.10,.22,p.x*s),side('upperarm',s):ss(.10,.22,p.x*s)},step=.054,h=.068,taper=.02)
for s in(1,-1): tube([Vector((s*.112,y,zA+.122+.020*math.cos(y*11)-.040*abs(y/.15)**2)) for y in np.linspace(-.155,.155,14)],.011,'edge','chest',8,uvs=3)
# пояс-канат, узел, ножны
for k in range(3):
    tube([ell(0,0,1.005+.018*k+.004*math.sin(t*3+k),.196+.003*(k==1),.156+.003*(k==1),t) for t in np.linspace(0,math.tau,48)],.012,'cord' if k==1 else 'wrap','hips',8,uvs=4)
tube([Vector((-.05+.03*q+.02*math.sin(q*5),-.175-.02*math.sin(q*3),1.02-.24*q)) for q in np.linspace(0,1,12)],lambda q:.010-.003*q,'cord',lambda p:{'hips':1},8,uvs=4)
tube([Vector((-.03-.05*q,-.175-.03*math.sin(q*3),1.02-.19*q)) for q in np.linspace(0,1,12)],lambda q:.010-.003*q,'cord',lambda p:{'hips':1},8,uvs=4)
bc=Vector((-.118,-.205,.905)); tube([Vector((-.10,-.178,1.02)),Vector((-.108,-.200,.97)),bc+Vector((0,0,.024))],.0045,'cord','hips',6,uvs=5)
grid([[bc+Vector((math.cos(t)*.026*math.sin(a),math.sin(t)*.026*math.sin(a),.026*math.cos(a))) for t in np.linspace(0,math.tau,22,endpoint=False)] for a in np.linspace(.06,math.pi-.06,14)],'gold','hips',True,True)
tube([bc+Vector((math.cos(t)*.0268,math.sin(t)*.0268,-.004)) for t in np.linspace(0,math.tau,22)],.0024,'edge','hips',5); tube([bc+Vector((x,-.002,-.0245+.4*x*x/.026)) for x in(-.018,0,.018)],.0028,'dark','hips',5)
sa=[Vector((.205+.03*q,-.24+.86*q,1.06-.30*q-.10*q*q+.02)) for q in np.linspace(0,1,24)]
tube(sa,lambda q:.0205-.004*q,'saya','hips',14,flat=.72,uvs=2)
for i in(0,1,5,23): tube([sa[i]-(sa[1]-sa[0])*.10,sa[i]+(sa[1]-sa[0])*.12],.0235,'gold','hips',14,uvs=3)
# ---------- голова, маска
hz=N['head'].z; hc=Vector((0,.004,hz+.105))
P=[[hc+Vector((math.cos(t)*.074*math.sin(a),math.sin(t)*.092*math.sin(a),.112*math.cos(a))) for t in np.linspace(0,math.tau,32,endpoint=False)] for a in np.linspace(.05,math.pi-.05,20)]
grid(P,'dark','head',True,True)
P=[[Vector((math.cos(t)*r,.012+math.sin(t)*r,z)) for t in np.linspace(0,math.tau,20,endpoint=False)] for z,r in((1.47,.062),(1.54,.054),(1.62,.054))]; grid(P,'dark','head',True)
MR,MC=230,180; P=[]; g=lambda x,s:math.exp(-(x/s)**2)
def mpt(u,v):
    a=abs(u); hw=.086*max(0,1-abs(v)**3.4)**(1/2.2)*(1-.30*max(0,-v)**1.5)
    y=.054*a**2.5+.030*max(0,v)**3.0+.012*max(0,-v)**4
    y-=.031*g(u,.085+.085*ss(.05,-.14,v))*ss(.40,-.12,v)*(1-ss(-.12,-.19,v))
    y-=.0165*g(v-.285-.24*(a-.36),.060)*ss(.02,.14,a)*(1-ss(.72,.98,a)); y+=.017*g(v-.135-.20*(a-.42),.085)*g(a-.42,.24)
    y-=.0125*g(v+.06-.22*(a-.45),.10)*g(a-.54,.20); y+=.0075*g(a-.27-.42*max(0,-v-.12),.040)*ss(-.10,-.20,v)*(1-ss(-.62,-.72,v))
    y+=.010*g(a-.62,.17)*g(v+.42,.20); y-=.0085*g(v+.385+.5*a*a,.035)*g(u,.26); y-=.0080*g(v+.555+.4*a*a,.045)*g(u,.20); y-=.017*g(v+.83,.13)*g(u,.24); y-=.006*g(u,.05)*g(v-.52,.20)
    return Vector((hw*u,hc.y-.116+y,hc.z-.006+.128*v))
def poly(pts): # знаковое расстояние до выпуклого осколка (вершины против часовой)
    E=[]
    for (x0,y0),(x1,y1) in zip(pts,pts[1:]+pts[:1]):
        l=math.hypot(x1-x0,y1-y0); E.append(((y1-y0)/l,-(x1-x0)/l,x0,y0))
    return lambda u,v:max(nx*(u-x)+ny*(v-y) for nx,ny,x,y in E)
SH=[poly([(-.18,.99),(-.40,.74),(-.52,.78),(-.9,1.3),(-.2,1.3)][::1]),poly([(-.50,.79),(-.66,.50),(-1.3,.42),(-1.3,1.3),(-.6,1.3)]),poly([(.60,-.20),(.80,-.47),(1.3,-.62),(1.3,.02),(.93,.03)]),poly([(.70,-.86),(.62,-.99),(.9,-1.2),(1.2,-.8)])]
def hole(u,v):
    a=abs(u); eye=(math.hypot((a-.41)/.215,(v-.125-.26*(a-.41))/.038)-1)*.038; m=max(abs(v+.465+.55*a*a)-.013*max(0,1-(a/.33)**2),a-.33)
    return min(eye,m,*(f(u,v) for f in SH))
QU=[]
for i in range(MR):
    row=[]; q=[]
    for c in range(MC):
        u=2*c/(MC-1)-1; v=1-2*i/(MR-1)
        for _ in range(3): # подтягиваем вершины к краю скола: край ровный, без лесенки
            f=hole(u,v)
            if abs(f)>.0095: break
            e=1e-3; gx=(hole(u+e,v)-hole(u-e,v))/(2*e); gy=(hole(u,v+e)-hole(u,v-e))/(2*e); k=gx*gx+gy*gy
            if k<.05: break
            u-=f*gx/k; v-=f*gy/k
        u=max(-1,min(1,u)); v=max(-1,min(1,v)); row.append(mpt(u,v)); q.append((u,v))
    P.append(row); QU.append(q)
def mh(r,c):
    q=[QU[r][c],QU[r][c+1],QU[r+1][c+1],QU[r+1][c]]; return hole(sum(a for a,_ in q)/4,sum(b for _,b in q)/4)<0
grid(P,'mask','head',solid=.0085,holes=mh,uv=lambda r,c:(QU[r][c][0]*.5+.5,QU[r][c][1]*.5+.5))
for s in(1,-1):
    e=mpt(s*.40,.125)+Vector((0,.022,0)); grid([[e+Vector((math.cos(t)*.0062*math.sin(a),math.sin(t)*.004*math.sin(a),.0036*math.cos(a))) for t in np.linspace(0,math.tau,10,endpoint=False)] for a in np.linspace(.1,3.04,6)],'ember','head',True,True)
    tube([mpt(s*.93,.05)+Vector((0,-.004,0)),mpt(s*.93,.05)+Vector((s*.012,.03,.004)),Vector((s*.090,.03,hc.z+.02)),Vector((s*.050,.10,hc.z+.03))],.0042,'cord','head',6)
# ---------- шляпа
Hc=Vector((0,-.004,hz+.142)); R0=.385; tilt=.060
def hat(r,t,o=0):
    r=r*.95
    q=r/(R0*.95); z=.172*(1-q**1.28)-.012*q**6+.0035*math.sin(t*36)*ss(.1,.4,q)+.008*nz(math.cos(t)*2,math.sin(t)*2,q*2)*q+o
    p=Vector((math.cos(t)*r,math.sin(t)*r,z)); return Hc+Vector((p.x,p.y*math.cos(tilt)-p.z*math.sin(tilt),p.y*math.sin(tilt)+p.z*math.cos(tilt)))
C=216; rad=[.012,.03,.06,.10,.14,.18,.22,.26,.30,.335,.36,.385]
def rr(r,c):
    t=c/C*math.tau; return r if r<.35 else r+(r-.35)/.035*(.012*nz(t*3,1,1)+.010*nz(t*19,2,2)-(.055 if 1.1<t<1.32 else 0)-(.035 if 4.35<t<4.47 else 0))
grid([[hat(rr(r,c)+.004*(i%2),c/C*math.tau,.004*(i%2)) for c in range(C)] for i,r in enumerate(rad)],'straw','head',True,solid=.007,uv=lambda r,c:(c/C*6,rad[r]*3.2),name='hat')
for r,w_ in((.10,.004),(.20,.004),(.30,.004),(.352,.006)):
    tube([hat(r,t,.007) for t in np.linspace(0,math.tau,72)],w_*.7,'strawdark','head',5,uvs=5)
    tube([hat(r,t,-.012) for t in np.linspace(0,math.tau,72)],w_,'bamboo','head',5,uvs=5)
for k in range(14): t=k/14*math.tau; tube([hat(r,t,-.010) for r in(.05,.15,.25,.35)],.0042,'bamboo','head',5,uvs=5)
it=[]
for k in range(620):
    t=rng.random()*math.tau; r=.330+.045*rng.random(); L=.015+.065*rng.random()**2.2; it.append(([hat(r,t,.003),hat(r+L*.6,t+.04*rng.normal(),-.006*rng.random()),hat(r+L,t+.08*rng.normal(),-.03*rng.random())],lambda q:.0019*(1-.7*q)))
tubes(it,'straw','head',4)
tube([hat(.012,0,.0),hat(.008,0,.018)],.018,'strawdark','head',10,uvs=5)
# внутреннее кольцо, которым шляпа держится на голове, и шнуры под подбородок
for k in range(3): tube([Vector((math.cos(t)*(.098+.003*k),hc.y+math.sin(t)*(.112+.003*k),hz+.168+.010*k)) for t in np.linspace(0,math.tau,40)],.0075,'wrap','head',7,uvs=5)
for t in np.linspace(0,math.tau,6,endpoint=False): tube([Vector((math.cos(t)*.100,hc.y+math.sin(t)*.114,hz+.185)),hat(.135,t,-.014)],.0045,'bamboo','head',5,uvs=5)
for s in(1,-1):
    tube([Vector((s*.101,-.012,hz+.168)),Vector((s*.097,-.045,hc.z-.01)),Vector((s*.080,-.074,hc.z-.075)),Vector((s*.040,-.104,hc.z-.128)),Vector((s*.004,-.112,hc.z-.147))],.0046,'cord','head',7,uvs=5)
    tube([Vector((0,-.114,hc.z-.147)),Vector((s*.016,-.124,hc.z-.170)),Vector((s*.010,-.128,hc.z-.215))],.0040,'cord','head',6,uvs=5)
# ---------- волосы, шарф, плащ
def wh(p): a=ss(hz-.10,hz+.04,p.z); return {'head':a,'chest':1-a}
it=[]
for k in range(330):
    fr=k<90
    a=(rng.choice([-1,1])*rng.uniform(.74,1.08)-math.pi/2) if fr else rng.uniform(-.30,math.pi+.30)
    L=rng.uniform(.18,.40) if fr else rng.uniform(.26,.56); b=hc+Vector((math.cos(a)*.082,math.sin(a)*.094,rng.uniform(.03,.09))); pts=[]; ph=rng.random()*2+3*round(a*3)
    for j in range(10):
        q=j/9; o=.010+.050*ss(.25,.7,q); pts.append(b+Vector((math.cos(a)*o+.020*math.sin(q*4+ph)*q,math.sin(a)*o+.018*math.cos(q*3+ph)*q,-L*q)))
    it.append((pts,lambda q:.0040*(1-.88*q)))
tubes(it,'hair',wh,4,wind=lambda p:.5*ss(hz+.08,hz-.25,p.z),flat=.5)
# соломенная накидка мино: правое плечо и спина, слева спереди открыт доспех
it=[]; zb=lambda d:np.interp(d,[0,.06,.13,.22,.6],[1.520,1.508,1.470,1.390,1.02]); rb=lambda d:np.interp(d,[0,.06,.13,.22,.6],[.105,.165,.222,.245,.292])
for k in range(2300):
    a=rng.uniform(-math.pi*.5-.55,math.pi*1.5-.55); fa=(a+math.pi*2.5)%math.tau # угол от -Y
    if -.42<math.sin(a)*0+((a+math.pi/2+math.pi)%math.tau-math.pi)<1.35: continue
    lay=k%4; d0=.015+.055*lay+.03*rng.random(); L=rng.uniform(.17,.31)+.05*(math.sin(a)>.3); kx=abs(math.cos(a))**2.2; pts=[]; j1=rng.normal()*.10; j2=rng.normal()*.012
    for j in range(7):
        q=j/6; d=d0+L*q; aa=a+j1*q*q; r=rb(d)*(1-kx)+(.105+d*.92)*kx; z=zb(d)*(1-kx)+(1.590-.02*d-.07*max(0,d-.30))*kx
        pts.append(Vector((math.cos(aa)*r*1.04,.014+math.sin(aa)*(r*.92),z+.020-.006*lay+.014*math.sin(q*3.1)*rng.random()+j2*q)))
    wd=rng.uniform(.0030,.0058); it.append((pts,lambda q,wd=wd:wd*(1-.75*q**2)))
def wm(p):
    x=abs(p.x); a=ss(.13,.27,x)*ss(1.42,1.50,p.z); return {'chest':1-a,side('upperarm',p.x):a}
tubes(it,'mino',wm,4,wind=lambda p:.10*ss(1.5,1.2,p.z),flat=.35)
for k in range(2): tube([Vector((math.cos(t)*(.118+.01*k),.012+math.sin(t)*(.108+.01*k),1.532-.012*k+.004*math.sin(t*22))) for t in np.linspace(0,math.tau,60)],.0085,'rope','chest',7,uvs=6)
for k in range(4):
    P=[]
    for i in range(72):
        t=i/72*math.tau; cr=.104+.018*(k%2)+.012*nz(math.cos(t)*2,math.sin(t)*2,k*4.); z=1.468+.026*k+.020*math.sin(t+k*1.7)-.018*math.cos(t-1.57)*0+(-.030 if math.sin(t)<0 else .0)*abs(math.sin(t))
        c=Vector((math.cos(t)*cr*1.12,.010+math.sin(t)*cr,z)); d=Vector((math.cos(t),math.sin(t),0)); row=[]
        for j in range(14):
            b=j/14*math.tau; rr2=.024*(1+.30*nz(t*3,math.cos(b)*1.3+k*5,math.sin(b)*1.3)+.16*math.sin(b*3+t*5)); row.append(c+d*math.cos(b)*rr2+Z*math.sin(b)*rr2*.9)
        P.append(row)
    P.append(P[0]); grid(P,'scarf','chest',True,uvs=3)
for k,(L,x0_,w0) in enumerate(((1.35,.07,.125),(1.0,.02,.095))): # концы шарфа летят по ветру
    P=[]
    for i in range(60):
        q=i/59; c=Vector((x0_+.62*L*q**1.15,.115+.34*L*q-.10*math.sin(q*4+k),1.50-.34*L*q**1.25+.050*math.sin(q*9+k*2)*q)); w_=w0*(1-.18*q)*ss(-.06,.06,q); row=[]
        tw=.9*math.sin(q*3.4+k)
        for j in range(15):
            e=j/14-.5; rag=0 if q<.9 else .05*nz(j*.9,k*3,2)*(q-.9)*10
            row.append(c+Vector((.10*rag,0,0))+Vector((.18*math.sin(tw),math.sin(tw)*.7,math.cos(tw)))*(e*w_)+Vector((0,.020*math.sin(e*13+q*8),0))*(.3+q))
        P.append(row)
    grid(P,'scarf','chest',solid=.004,uvs=3,wind=lambda p:min(1,max(0,(p.x+p.y-.2)*1.1)))
RW,CL=90,170; P=[]; ln=[]
for c in range(CL):
    t=c/(CL-1); ln.append(1.06+.05*nz(t*5,1,1)+.13*nz(t*16,2,5)+.07*nz(t*47,3,7)-.10*abs(2*t-1)**3)
for i in range(RW):
    v=i/(RW-1); row=[]
    for c in range(CL):
        t=c/(CL-1); a=math.pi/2+(t-.5)*math.radians(196); d=v*ln[c]
        r=np.interp(d,[0,.06,.13,.22,.6,1.1],[.100,.165,.215,.228,.272,.350]); z=1.515-np.interp(d,[0,.06,.13,.22,1.2],[0,.018,.060,.135,1.10])
        amp=.030*ss(.10,.75,d)+.004; f=amp*(math.sin(a*13+1.3*math.sin(d*4))+.45*math.sin(a*27+d*3))+.020*nz(a*2,d*4,3)
        row.append(Vector((math.cos(a)*(r*1.06+f)+.10*d*d,.018+math.sin(a)*(r*.90+f)+.10*d*d*max(0,math.sin(a)),z)))
    P.append(row)
def ch(r,c):
    v=r/(RW-1); t=c/(CL-1); return (v>.62 and nz(t*23,v*3,9)>.42-.25*(v-.62)) or nz(t*9,v*8,21)>.56
grid(P,'cloak',lambda p:{'chest':ss(1.05,1.38,p.z)+.001,'spine':(1-ss(1.05,1.38,p.z))*ss(.7,1.1,p.z),'hips':1-ss(.7,1.1,p.z)},solid=.005,uvs=2.4,holes=ch,wind=lambda p:ss(1.35,.45,p.z),name='cloak')
# ---------- катана в кости оружия
bpy.ops.object.select_all(action='DESELECT'); ob=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=kat)
k=[o for o in bpy.data.objects if o not in ob and o.type=='MESH'][0]; k.parent=None
import mathutils
co=np.array([v.co for v in k.data.vertices]); print('KATANA',co.min(0),co.max(0))
wd=[np.ptp(co[(co[:,2]>z)&(co[:,2]<=z+.05)][:,:2],axis=0).round(3).tolist() if ((co[:,2]>z)&(co[:,2]<=z+.05)).any() else None for z in np.arange(co[:,2].min(),co[:,2].max(),.05)]; print('WIDTH by z',wd)
B=arm.data.bones['handslot.r']; print('HANDSLOT',[list(map(lambda x:round(x,2),r)) for r in B.matrix_local.to_3x3()],B.head_local)
grip=hp(.082,0,-.024) # s=-1 после цикла: правая рука
M=mathutils.Matrix.Translation(grip)@mathutils.Matrix.Rotation(math.radians(90),4,'X')
k.data.transform(M@mathutils.Matrix.Translation((0,0,-(co[:,2].min()+.16)))); k.matrix_world.identity()
k.data.materials[0]=mat('katana'); u2=k.data.uv_layers.new(name='wind')
for l in k.data.loops: u2.data[l.index].uv=(0,0)
k.data.uv_layers[0].name='UVMap'
for g_ in list(k.vertex_groups): k.vertex_groups.remove(g_)
k.vertex_groups.new(name='hand.r').add(range(len(k.data.vertices)),1,'REPLACE'); PARTS.append(k)
bpy.ops.object.select_all(action='DESELECT')
for o in PARTS: o.select_set(True)
bpy.context.view_layer.objects.active=PARTS[0]; bpy.ops.object.join(); H=bpy.context.object; H.name='Hero'
md=H.modifiers.new('a','ARMATURE'); md.object=arm; H.parent=arm
print('TRIS',sum(len(p.vertices)-2 for p in H.data.polygons),'mats',[m.name for m in H.data.materials])
bpy.ops.export_scene.gltf(filepath=out,export_animation_mode='ACTIONS',export_def_bones=False,export_materials='EXPORT')
