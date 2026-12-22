"""Набор деталей мира -> game/models/kit.glb и kit.json (коллизии). venv/bin/python env.py [имена через запятую]"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import *
G=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game'); rng=np.random.default_rng(4); KIT={}; COL={}
class O:
    def __init__(s,n): s.p=[]; s.c=[]; KIT[n]=s; s.n=n
    def add(s,g,mat,**kw): V,F,U=g; p=Part(V,F,U,mat,**kw); p.C[:,3]=rng.random(); s.p.append(p); return p
    def loft(s,P,mat,cap=True,us=1.,**kw): return s.add(grid(np.asarray(P,float),True,cap,us),mat,**kw)
    def tube(s,path,r,mat,n=8,flat=1.,us=1.,**kw): return s.loft(tubeP(path,r,n,flat),mat,us=us,**kw)
    def beam(s,a,b,w,h,mat,bev=.012,sag=0,n=6,rough=.004,roll=0,us=.8):
        """Брус от a к b с фасками, лёгкой кривизной и неровностью."""
        a,b=np.array(a,float),np.array(b,float); d=b-a; L=np.linalg.norm(d); d/=L; up=A(0,0,1) if abs(d[2])<.95 else A(0,1,0); x=np.cross(d,up); x/=np.linalg.norm(x); u=np.cross(x,d)
        if roll: c_,s_=math.cos(roll),math.sin(roll); x,u=x*c_+u*s_,u*c_-x*s_
        hw,hh=w/2,h/2; b_=min(bev,hw*.6,hh*.6); sec=[(-hw+b_,-hh),(hw-b_,-hh),(hw,-hh+b_),(hw,hh-b_),(hw-b_,hh),(-hw+b_,hh),(-hw,hh-b_),(-hw,-hh+b_)]; sd=rng.random()*99; P=[]
        for i in range(n+1): q=i/n; c=a+d*L*q-A(0,0,1)*sag*4*q*(1-q)+x*rough*nz(q*4,sd,1)+u*rough*nz(q*4,sd,2); P.append([c+x*(p+rough*nz(q*9,k,sd))+u*(z+rough*nz(q*9,k,sd+3)) for k,(p,z) in enumerate(sec)])
        return s.loft(P,mat,us=us,smooth=30,fix=True)
    def box(s,c,sz,mat,bev=.015,rot=0,**kw): c=np.array(c,float); d=A(math.cos(rot),math.sin(rot),0)*sz[0]/2; return s.beam(c-d,c+d,sz[1],sz[2],mat,bev,**kw)
    def rock(s,c,sz,mat,seed,sub=3,amp=.22,flat=.0):
        import bmesh as bm; b=bm.new(); bm.ops.create_icosphere(b,subdivisions=sub,radius=1); V=np.array([v.co for v in b.verts]); F=[tuple(v.index for v in f.verts) for f in b.faces]; b.free()
        n=np.array([amp*nz(*(v*1.1+seed))+amp*.5*nz(*(v*2.7+seed*2))+amp*.22*nz(*(v*6.+seed)) for v in V]); k=np.sign(V)*np.abs(V)**.72; V=k*(1+n[:,None])*np.array(sz)/2; V[:,2]=np.maximum(V[:,2],-sz[2]*.42); V+=np.array(c); return s.add((V,F,[(0,0)]*sum(len(f) for f in F)),mat,smooth=48)
    def slab(s,c,sz,mat,seed,n=(5,4,2),r=.03,amp=.018,yaw=0):
        """Тёсаный камень: скруглённые кромки, сколы, неровный верх."""
        V=[];F=[];ix={}
        def vid(p):
            k=tuple(round(q,4) for q in p)
            if k in ix: return ix[k]
            v=np.array(p)*sz; i_=np.clip(np.abs(v),0,np.array(sz)/2-r)*np.sign(v); o=v-i_; l=np.linalg.norm(o)
            if l>1e-6: v=i_+o/l*min(l,r)
            w=v+c; w=w+A(nz(w[0]*4,w[1]*4,seed),nz(w[0]*4,w[2]*4,seed+3),nz(w[0]*3,w[1]*3,seed+7))*amp+A(0,0,.35*amp*nz(w[0]*11,w[1]*11,seed)); ix[k]=len(V); V.append(w); return ix[k]
        for ax in range(3):
            a,b=[i for i in range(3) if i!=ax]
            for sg in(-.5,.5):
                if ax==2 and sg<0: continue
                for i in range(n[a]):
                    for j in range(n[b]):
                        q=[]
                        for di,dj in((0,0),(1,0),(1,1),(0,1)): p=[0,0,0]; p[ax]=sg; p[a]=(i+di)/n[a]-.5; p[b]=(j+dj)/n[b]-.5; q.append(vid(p))
                        if len(set(q))==4: F.append(tuple(q))
        V=np.array(V)
        if yaw: cc,ss_=math.cos(yaw),math.sin(yaw); d=V-c; V=np.array(c)+np.stack([d[:,0]*cc-d[:,1]*ss_,d[:,0]*ss_+d[:,1]*cc,d[:,2]],-1)
        return (V,F)
    def slabs(s,L,mat):
        VV=[];FF=[];o=0
        for V,F in L: VV.append(V); FF+=[tuple(i+o for i in f) for f in F]; o+=len(V)
        return s.add((np.concatenate(VV),FF,[(0,0)]*sum(len(f) for f in FF)),mat,smooth=46,out=False,fix=True)
    def cbox(s,c,sz,yaw=0): s.c.append(['b',*map(float,c),*map(float,sz),float(yaw)])
    def ccyl(s,x,y,r,h=3): s.c.append(['c',float(x),float(y),float(r),float(h)])
def ngon(r,n,z,rot=0,wob=0,c=(0,0),sd=0): return [A(c[0]+math.cos(t+rot)*r*(1+wob*nz(t,z*3,2+sd)),c[1]+math.sin(t+rot)*r*(1+wob*nz(t,z*3,5+sd)),z) for t in np.arange(n)/n*TAU]
# ---------- тории
def torii(name,seed,broken=0,small=False):
    o=O(name); W,H=1.85,4.15
    for s in(1,-1):
        t=np.arange(24)/24*TAU; P=[]
        for i in range(18): z=i/17*H; r=.185-.022*i/17+.004*nz(z*2,s,3+seed); cx=s*(W-.16*i/17); P.append(np.stack([cx+np.cos(t)*(r+.005*vnz(np.cos(t)*3,np.sin(t)*3,z*1.2+s*5+seed)),np.sin(t)*(r+.004*vnz(t*3,z*1.2,9)),np.full(24,z)],-1))
        o.loft(P,'torii_red',us=.8); o.loft([ngon(r,24,z,c=(s*(W-.002),0)) for z,r in((0,.225),(.40,.215),(.46,.208),(.48,.19))],'torii_black',us=.8,smooth=35); o.loft([ngon(r,22,z,0,.10,(s*W,0),s) for z,r in((-.5,.42),(-.02,.40),(.05,.385),(.085,.34),(.10,.2))],'stone',us=.8); o.ccyl(s*W,0,.30)
    R=lambda hy,z0,z1,b=.02:[(-hy+b,z0),(hy-b,z0),(hy,z0+b),(hy,z1-b),(hy-b,z1),(-hy+b,z1),(-hy,z1-b),(-hy,z0+b)]
    def bar(xs,sec,mat,bend=0,tp=0): L=max(abs(xs[0]),abs(xs[-1])); o.loft([[A(x+tp*z*np.sign(x)*(abs(x)/L)**8,y,z+bend*(abs(x)/L)**2.4+.005*nz(x*3,y*20,z*20+seed)) for y,z in sec] for x in xs],mat,us=.8,smooth=35,fix=True)
    bar(np.linspace(-2.35,2.35,12),R(.075,3.20,3.47),'torii_red')
    for s in(1,-1):
        for d in(-1,1): bar([s*(W-.125)+d*.20-.05,s*(W-.125)+d*.20+.05],R(.095,3.42,3.52,.01),'torii_black')
    k=2.62 if not broken else .9; bar(np.linspace(-2.62,k,26),R(.13,4.10,4.33),'torii_red',.16); bar(np.linspace(-2.88,k+.2 if broken else 2.88,26),[(-.20,4.33),(.20,4.33),(.235,4.36),(.25,4.47),(.02,4.585),(-.02,4.585),(-.25,4.47),(-.235,4.36)],'torii_black',.20)
    if not small: bar([-.13,.13],R(.07,3.46,4.12,.01),'torii_red'); bar([-.21,.21],[(-.135,3.52),(-.09,3.52),(-.075,4.10),(-.13,4.10)],'torii_black'); bar([-.165,.165],[(-.142,3.565),(-.11,3.565),(-.11,4.055),(-.137,4.055)],'plaque')
def shimenawa():
    o=O('shimenawa'); rope=lambda x:A(x,-.21,3.10-.34*(1-(x/1.62)**2))
    for k in range(3):
        P=[]
        for x in np.linspace(-1.62,1.62,90): R_=.030+.052*(1-(x/1.62)**2); a=x*15+k*TAU/3; b=np.arange(10)/10*TAU; P.append(rope(x)+A(0,math.cos(a),math.sin(a))*R_*.62+np.stack([0*b,np.cos(b),np.sin(b)],-1)*R_*.74)
        o.loft(P,'rope',us=2)
    for k in range(34): x=rng.uniform(-1.5,1.5); p=rope(x); L=rng.uniform(.10,.34); o.tube([p+A(.03*q*nz(k,1,1),-.03,-.06-L*q) for q in(0,.5,1)],.004,'rope',4,us=3)
    for x in(-1.05,-.36,.36,1.05):
        p=rope(x)+A(0,-.075,-.07); w=.085; z=0;xo=0
        for j in range(5): a=p+A(xo,-.012*j,z); h=.125; m=o.add(grid(np.array([[a+A(-w/2,0,0),a+A(0,-.006,0),a+A(w/2,0,0)],[a+A(-w/2,.012,-h),a+A(0,-.010,-h),a+A(w/2,-.018,-h)]])),'paper',smooth=0,out=False); m.C[:,2]=.35*(1+j)/5; z-=h*.92; xo+=.045*(1 if j%2==0 else -1)
# ---------- фонари, могилы, статуи
def lantern(name,seed,broken=False):
    o=O(name); sd=seed
    for p in(((-.4,.38),(.10,.37),(.14,.33)),((.14,.29),(.24,.28),(.29,.20))): o.loft([ngon(r,6,z,0,.03,sd=sd) for z,r in p],'stone',smooth=25,bevel=.012)
    o.loft([ngon(r,18,z,0,.07,sd=sd) for z,r in((.27,.165),(.33,.145),(.62,.13),(.65,.155),(.70,.155),(.73,.13),(1.0,.145))],'stone'); o.ccyl(0,0,.34,2)
    if broken: o.rock((.45,.2,.12),(.5,.45,.4),'stone',seed,2); o.rock((.1,-.5,.08),(.34,.3,.3),'stone',seed+3,2); return
    o.loft([ngon(r,6,z,0,.02,sd=sd) for z,r in((.98,.17),(1.06,.29),(1.13,.32),(1.17,.31))],'stone',smooth=25,bevel=.01)
    for k in range(6):
        a=k/6*TAU; c=A(math.cos(a)*.225,math.sin(a)*.225,0); t=A(-math.sin(a),math.cos(a),0); n=A(math.cos(a),math.sin(a),0); o.loft([[c+t*u+n*v+A(0,0,z) for u,v in((-.038,-.03),(.038,-.03),(.03,.025),(-.03,.025))] for z in(1.17,1.52)],'stone',smooth=20)
        a+=PI/6; c=A(math.cos(a),math.sin(a),0)*.178; t=A(-math.sin(a),math.cos(a),0)
        for u in(-.035,.035): o.beam(c+t*u+A(0,0,1.17),c+t*u+A(0,0,1.52),.012,.014,'torii_black',.002,n=1,rough=0)
        for z in(1.28,1.40): o.beam(c-t*.085+A(0,0,z),c+t*.085+A(0,0,z),.010,.010,'torii_black',.002,n=1,rough=0)
    o.loft([ngon(.150,6,z) for z in(1.18,1.51)],'glow',smooth=0); P=[]
    for z,r in((1.50,.30),(1.53,.44),(1.575,.45),(1.63,.33),(1.70,.215),(1.78,.13),(1.80,.10)):
        t=np.arange(36)/36*TAU; k=np.cos((t%(TAU/6))-PI/6); hx=math.cos(PI/6)/k; cor=(hx-math.cos(PI/6))/(1-math.cos(PI/6)); P.append(np.stack([np.cos(t)*r*hx,np.sin(t)*r*hx,z+.075*cor**2*float(ss(.2,.44,r))+.006*vnz(t*3,r*9,sd)],-1))
    o.loft(P,'stone'); o.loft([ngon(r,14,z) for z,r in((1.79,.07),(1.83,.10),(1.86,.06),(1.90,.085),(1.96,.095),(2.02,.06),(2.07,.008))],'stone')
def graves():
    for i in range(4): # стелы на ступенчатых основаниях
        o=O('grave%d'%i); h=(.95,.72,1.15,.60)[i]; w=(.30,.34,.27,.42)[i]; L=[o.slab(A(0,0,.02),(.78,.72,.26),'',i,(4,4,2)),o.slab(A(0,0,.22),(.54,.50,.20),'',i+3,(4,4,2))]; o.slabs(L,'stone'); P=[]
        for z in np.linspace(.30,.30+h,9): q=(z-.3)/h; k=1-.06*q; tp=(1-max(0,q-.88)/.12*.35) ; P.append([A(x*w/2*k*tp+.004*nz(z*5,x,i),y*w*.42*k*tp,z) for x,y in((-1,-.8),(-.8,-1),(.8,-1),(1,-.8),(1,.8),(.8,1),(-.8,1),(-1,.8))])
        if i==3: P=[[p*A(1,1,1)+A(0,0,.05*max(0,1-abs(p[0])/.2)*(j>6)) for p in r] for j,r in enumerate(P)]
        o.loft(P,'stone_g',smooth=30,fix=True); 
        for k in range(3+i%2): o.box((0,-w*.42*.985,.30+h*(.80-.18*k)),(w*.34*(1-.3*(k%2)),.010,h*.10),'stone_d',.002,n=1,rough=0) # высеченные знаки
        for x in(-.16,.16): o.loft([ngon(r,8,z,c=(x,-.30)) for z,r in((.12,.035),(.26,.045),(.27,.03))],'stone')
        o.cbox((0,0,.5),(.62,.58,1.2))
    o=O('gorinto') # пятиярусная ступа
    o.slabs([o.slab(A(0,0,.0),(.92,.92,.3),'',9,(4,4,2)),o.slab(A(0,0,.32),(.56,.56,.42),'',11,(4,4,3))],'stone'); o.loft([ngon(r,20,z,0,.03) for z,r in((.52,.20),(.58,.27),(.72,.31),(.86,.28),(.94,.20))],'stone'); P=[]
    for z,r in((.92,.24),(.95,.40),(1.02,.42),(1.12,.28),(1.22,.15)): t=np.arange(32)/32*TAU; sq=1/np.maximum(np.abs(np.cos(t)),np.abs(np.sin(t))); P.append(np.stack([np.cos(t)*r*sq*.86,np.sin(t)*r*sq*.86,z+.09*np.maximum(0,sq-1.15)*(r>.35)*2],-1))
    o.loft(P,'stone',smooth=40); o.loft([ngon(r,16,z) for z,r in((1.20,.10),(1.26,.17),(1.34,.18),(1.36,.12),(1.42,.15),(1.52,.13),(1.62,.01))],'stone'); o.cbox((0,0,.7),(.8,.8,1.6))
    o=O('jizo') # каменный Дзидзо в красном переднике
    o.loft([ngon(r,14,z,0,.05) for z,r in((-.2,.27),(.10,.26),(.13,.20))],'stone'); o.loft([[A(p[0],p[1]*.82,p[2]) for p in ngon(r,20,z,0,.04)] for z,r in((.12,.17),(.20,.185),(.45,.165),(.62,.150),(.70,.115),(.73,.06))],'stone'); o.loft([[p*A(1,1,1)+A(0,-.012,0) for p in ngon(r,18,z,0,.02)] for z,r in((.70,.05),(.74,.092),(.81,.112),(.89,.104),(.95,.068),(.975,.01))],'stone')
    for x in(1,-1): o.rock((x*.036,-.118,.815),(.016,.010,.006),'stone_d',x,1); 
    o.tube([A(x,-.115+.4*x*x,.775+.8*x*x*0) for x in(-.022,0,.022)],.003,'stone_d',5); o.rock((0,-.155,.50),(.13,.07,.08),'stone',3,2)
    P=[]; 
    for q in np.linspace(0,1,8): a=np.linspace(-1.15,1.15,13)-PI/2; r=.128+.050*q; P.append(np.stack([np.cos(a)*r*1.05,np.sin(a)*r*.90,.695-.21*q*np.cos(a+PI/2)**.7+.006*np.sin(a*14)*q],-1))
    m=o.add(grid(np.array(P),us=2),'bib',solid=.004); o.tube([A(math.cos(q)*.115,math.sin(q)*.095,.70) for q in np.linspace(0,TAU,20)],.007,'bib',6); o.ccyl(0,0,.25,1)
    o=O('sotoba') # поминальные доски
    for k in range(7):
        x=(k-3)*.13+rng.normal()*.02; h=rng.uniform(1.3,2.0); tl=rng.normal()*.10; w=.085; P=[]
        for z,ww in((-.3,1),(h*.72,1),(h*.75,.72),(h*.78,1),(h*.81,.72),(h*.84,1),(h*.87,.72),(h*.90,.95),(h,.02)): P.append([A(x+tl*z*.5+sx*w/2*ww,sy*.008+.02*nz(k,z,1)*z,z) for sx,sy in((-1,-1),(1,-1),(1,1),(-1,1))])
        o.loft(P,'wood_old',smooth=20,fix=True); 
        for j in range(5): o.box((x+tl*(h*(.62-.11*j))*.5,-.010+.02*nz(k,h*.5,1)*h*.5,h*(.62-.11*j)),(.03,.004,.055),'ink',.001,n=1,rough=0)
    o.beam((-.5,.02,.55),(.5,.02,.57),.03,.035,'wood_old'); o.cbox((0,0,.5),(1.0,.15,1))
# ---------- жаровня
def brazier():
    o=O('brazier')
    for k in range(3): a=k/3*TAU+.4; o.tube([A(math.cos(a)*.46,math.sin(a)*.46,-.15),A(math.cos(a)*.24,math.sin(a)*.24,.62),A(math.cos(a)*.12,math.sin(a)*.12,.98),A(-math.cos(a)*.05,-math.sin(a)*.05,1.22)],.020,'iron_w',7)
    for z,r in((.70,.23),(.86,.30),(1.02,.35)): o.tube([A(math.cos(t)*r,math.sin(t)*r,z) for t in np.linspace(0,TAU,26)],.013,'iron_w',6)
    for k in range(12): a=k/12*TAU; o.tube([A(math.cos(a)*r,math.sin(a)*r,z) for z,r in((.62,.10),(.66,.19),(.86,.30),(1.05,.36),(1.12,.39))],.0095,'iron_w',5)
    for k in range(9): a=rng.random()*TAU; b=A(math.cos(a),math.sin(a),0); o.tube([-b*.17+A(0,0,.76+.03*k),b*.15+A(0,0,.80+.035*k+.08*rng.random())],.030,'coal',7,us=2)
    for k in range(9): a=k*.9; o.rock((math.cos(a)*(.50+.1*(k%2)),math.sin(a)*(.50+.1*(k%2)),.02),(.24,.2,.16),'stone',k,2)
    o.ccyl(0,0,.42,1.4)
# ---------- деревья
def trunk(o,h,r,mat='bark',seg=26,ring_=20,seed=0,fl=.55,us=.55,wob=.25):
    t=np.arange(ring_)/ring_*TAU; P=[]
    for i in range(seg): q=i/(seg-1); z=-.8+(h+.8)*q**1.6; rr=r*(1-.62*q)+r*1.25*fl*math.exp(-max(0,z+.1)*1.9); f=1+.30*math.exp(-max(0,z)*1.1)*np.sin(t*5+seed*2+.6*nz(z,seed,1))+.06*vnz(np.cos(t)*2.2,np.sin(t)*2.2,z*.5+seed*9)+.035*vnz(np.cos(t)*8,np.sin(t)*8,z*.6+seed); P.append(np.stack([np.cos(t)*rr*f+wob*nz(z*.1,seed,3),np.sin(t)*rr*f+wob*nz(z*.1,seed,7),np.full(ring_,z)],-1))
    o.loft(P,mat,us=us,smooth=70); return lambda z:(A(wob*nz(z*.1,seed,3),wob*nz(z*.1,seed,7),z),r*(1-.62*((z+.8)/(h+.8))**.625))
def card(o,c,d,up,L,W,mat,cell,bendz=.25,flex=1.,n=3):
    """Изогнутая карточка листвы: растёт от c вдоль d. Нормали развёрнуты наружу и вверх — мягкий свет без ряби."""
    d=d/np.linalg.norm(d); x=np.cross(d,up); x/=np.linalg.norm(x)+1e-9; u=np.cross(x,d); P=[]; UV=[]; cx,cy=cell%2*.5,cell//2*.5
    for i in range(n+1): q=i/n; m=c+d*L*q-u*0-A(0,0,1)*bendz*L*q*q; P.append([m-x*W/2-u*W*.10,m+u*W*.06,m+x*W/2-u*W*.10]); UV.append([(cx+.005,1-(cy+.485-.47*q)-.0),(cx+.25,1-(cy+.485-.47*q)),(cx+.495,1-(cy+.485-.47*q))])
    p=o.add(grid(np.array(P),uv=np.array(UV)),mat,out=False,smooth=180); p.C[:,2]=flex*np.clip(np.linalg.norm(p.P-c,axis=1)/L,0,1); p.C[:,3]=rng.random(); return p
def soft(o,cen,k=.75):
    for p in o.p:
        if p.mat.startswith('lf_'): n=p.P-cen; n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9; p.N=n*k+A(0,0,.45); p.N/=np.linalg.norm(p.N,axis=1,keepdims=True)
def cedar(name,seed,h,r,z0,snow=False,dens=1.,Lb=3.2):
    o=O(name); ax=trunk(o,h,r,seed=seed); z=z0; k=0; m='lf_pine_snow' if snow else 'lf_cedar'
    while z<h-.4:
        q=(z-z0)/(h-z0); L=Lb*(1-q)**.75+.5; a=k*2.4+rng.random()*.6; c,rr=ax(z); L*=rng.uniform(.75,1.12); d=A(math.cos(a),math.sin(a),.10-.45*(1-q)); o.tube([c,c+d*L*.45,c+d*L*.8-A(0,0,.08*L)],lambda t:.035*(1-.8*t)*(1-.5*q),'bark',5,us=1)
        for t in(.30,.62): 
            for sg in(-1,1): e=A(math.cos(a+sg*.75),math.sin(a+sg*.75),-.22); card(o,c+d*L*t,e,A(0,0,1)+.3*rng.normal(size=3),L*.62,L*.60,m,rng.integers(4),.20)
        card(o,c+d*L*.35,d,A(0,0,1),L*.85,L*.62,m,rng.integers(4),.22); z+=(.40-.18*q)/dens; k+=1
    c,_=ax(h-.6); 
    for a in(0,1.6): card(o,c,A(0.05,0,1),A(math.cos(a),math.sin(a),0),1.5,1.1,m,rng.integers(4),0)
    soft(o,A(0,0,(h+z0)*.45)); o.ccyl(0,0,r*1.45,4)
def cedar_near(name,seed): # высокий ствол у дороги: крона далеко вверху
    cedar(name,seed,24+seed%3,.46,11.5,dens=.55,Lb=4.2)
def maple(name,seed,scale=1.,bare=0):
    o=O(name); ps=[]; r_=np.random.default_rng(seed)
    def br(p,d,L,r,dep):
        n=6; pts=[p.copy()]; q=p.copy(); d=d/np.linalg.norm(d)
        for i in range(n):
            d=d+r_.normal(size=3)*.16*(1+.3*dep)+A(0,0,.05 if dep<2 else -.03); d/=np.linalg.norm(d); q=q+d*L/n; pts.append(q.copy())
            if dep<3 and i>=(3 if dep==0 else 1) and r_.random()<(.95 if dep==0 else .55): e=d*.55+r_.normal(size=3)*A(.8,.8,.30)+A(0,0,.10); br(q,e,L*r_.uniform(.55,.75),r*(1-.55*i/n)*.62,dep+1)
        o.tube(pts,lambda t:r*(1-.60*t),'bark_m',(10,7,5,4)[dep],us=1.2,smooth=70)
        if dep>=2: 
            for t in(2,4,6): ps.append((pts[t],d.copy()))
        elif dep==1: ps.append((pts[-1],d.copy()))
    br(A(0,0,-.4)*scale,A(.12*(seed%3-1),.1,1),2.7*scale,.17*scale,0); C=np.mean([p for p,_ in ps],0)
    for p,d in ps:
        if r_.random()<bare: continue
        for k in range(2): e=d*.5+r_.normal(size=3)*A(.8,.8,.35); card(o,p-e/np.linalg.norm(e)*.25,e,A(0,0,1)+.45*r_.normal(size=3),1.15*scale**.5,1.10*scale**.5,'lf_maple',r_.integers(4),.18)
    soft(o,C-A(0,0,.6),.8); o.ccyl(0,0,.26*scale,3)
def bamboo(name,seed,n=9,R=1.3):
    o=O(name); r_=np.random.default_rng(seed)
    for k in range(n):
        a=r_.random()*TAU; b=A(math.cos(a),math.sin(a),0)*R*r_.random()**.5; h=r_.uniform(7,11); r=r_.uniform(.030,.052); ln=r_.normal(size=2)*.8; pts=[]; rr=[]; z=-.3
        cen=lambda z:b+A(ln[0]*(z/h)**2.2,ln[1]*(z/h)**2.2,z-.5*(z/h)**4*np.hypot(*ln))
        node=.0
        while z<h: L=.30+.12*min(1,z/3); k_=1-.72*max(0,z/h); pts+=[cen(z),cen(z+L*.96)]; rr+=[r*k_,r*k_*.97]; pts.append(cen(z+L*.98)); rr.append(r*k_*1.13); z+=L
        t=np.arange(7)/7*TAU; P=np.array([p+np.stack([np.cos(t)*q,np.sin(t)*q,0*t],-1) for p,q in zip(pts,rr)]); m=o.loft(P,'bamboo_g',us=1,smooth=60); m.C[:,2]=.5*(m.P[:,2]/h).clip(0,1)**2; m.C[:,3]=r_.random()
        for z in np.linspace(h*.42,h*.98,8): 
            for j in range(2): a=r_.random()*TAU; d=A(math.cos(a),math.sin(a),.25); c=card(o,cen(z),d,A(0,0,1)+.4*r_.normal(size=3),r_.uniform(1.1,1.7),r_.uniform(.9,1.3),'lf_bamboo',r_.integers(4),.42); c.C[:,2]=c.C[:,2]*.6+.5*(z/h)**2
        o.ccyl(b[0],b[1],.09,3)
    soft(o,A(0,0,5),.6)
def deadtree():
    o=O('deadtree'); r_=np.random.default_rng(12)
    def br(p,d,L,r,dep):
        pts=[p.copy()]; q=p.copy(); n=8
        for i in range(n):
            d=d+r_.normal(size=3)*.22; d/=np.linalg.norm(d); q=q+d*L/n; pts.append(q.copy())
            if dep<3 and i>1 and r_.random()<.5: br(q,d*.4+r_.normal(size=3)*A(.9,.9,.5),L*.55,r*(1-.6*i/n)*.55,dep+1)
        o.tube(pts,lambda t:r*(1-.75*t),'bark_m',(10,7,5,4)[dep],us=1.2,smooth=70)
    br(A(0,0,-.4),A(.1,0,1),4.2,.20,0); o.ccyl(0,0,.28,3)
# ---------- дерево и камень построек
def tiled_roof(o,L,D,z,rise,mat='tile',over=.5,curve=.35,ridge=True,cols=None,thick=.10):
    """Двускатная крыша с выгибом: L вдоль X, скаты по ±Y. Ряды черепичных валиков."""
    n=cols or int(L/.24); hw=D/2+over; X=np.linspace(-L/2-over*.7,L/2+over*.7,n*4+1)
    for s in(1,-1):
        P=[]
        for q in np.linspace(0,1,12): zz=z+rise*(1-(q)**(1-curve*.45))-.0; yy=s*hw*q; up=.28*np.abs(X/(L/2+over*.7))**6*q**2; fr=((X-X[0])/(X[-1]-X[0])*n)%1; ro=.045*np.maximum(0,np.cos((fr-.5)*PI*2.2))**.7; st=.018*((q*11)%1); P.append(np.stack([X,np.full_like(X,yy),zz+up+ro+st],-1))
        P=np.array(P); P=P if s<0 else P[:,::-1]; o.add(grid(P,us=.5),mat,solid=thick,offset=1,smooth=50,fix=True)
        e=P[-1][::4]; 
        for p in e: o.loft([[p+A(math.cos(t)*.052,y*s,math.sin(t)*.052+.01) for t in np.arange(9)/9*TAU] for y in(-.03,.035)],mat,us=2)
    if ridge:
        x=np.linspace(X[0]-.05,X[-1]+.05,14); up=.28*0; sec=[(-.13,-.06),(.13,-.06),(.15,.10),(.10,.26),(.05,.33),(-.05,.33),(-.10,.26),(-.15,.10)]; o.loft([[A(a,y,z+rise+zz+.22*abs(a/X[-1])**5) for y,zz in sec] for a in x],mat,us=1,smooth=40,fix=True)
        for s in(1,-1): o.loft([[A(s*(X[-1]+.05+dx),y*k,z+rise+.22+zz*k) for y,zz in((-.17,-.14),(.17,-.14),(.21,.12),(.10,.34),(0,.52),(-.10,.34),(-.21,.12))] for dx,k in((0,1),(.07,.95),(.10,.5))],mat,smooth=30,fix=True)
def thatch(o,L,D,z,rise,over=.7,hole=None,seed=0):
    """Толстая соломенная крыша: четыре ската, мохнатый край."""
    hx,hy=L/2+over,D/2+over; C=88; t=np.arange(C)/C*4; k=t.astype(int); f=t-k; cr=np.array([(-1,-1),(1,-1),(1,1),(-1,1)],float); b=cr[k%4]*(1-f)[:,None]+cr[(k+1)%4]*f[:,None]; P=[]
    for q,dz in((.02,-.30),(0,-.34),(-.015,-.18),(0,.0),(.12,.10),(.3,.0),(.5,0),(.7,0),(.86,0),(.96,.02),(1.0,.0)):
        kx=lerp(hx,L*.30,max(0,q)); ky=lerp(hy,.10,max(0,q)**.96); rd=np.maximum(np.abs(b[:,0]),np.abs(b[:,1])); n=.05*vnz(b[:,0]*5,b[:,1]*5,q*6+seed)+.03*vnz(b[:,0]*16,b[:,1]*16,q*14+seed); sag=-.18*vnz(b[:,0]*1.2,b[:,1]*1.2,seed+q)*(q>.05)*(q<.95); P.append(np.stack([b[:,0]*(kx+n),b[:,1]*(ky+n),z+rise*max(0,q)**1.08+dz+n+sag],-1))
    P=np.array(P); ho=None
    if hole is not None: ho=np.zeros((len(P),C),bool); cx,cy,hr=hole; ho=np.hypot(P[...,0]-cx,P[...,1]-cy)<hr*(1+.4*vnz(P[...,0]*3,P[...,1]*3,1)); ho&=np.arange(len(P))[:,None]>3
    o.add(grid(P,True,False,.45,holes=ho),'thatch',smooth=60,solid=.10 if hole is not None else 0,offset=-1)
    o.loft([[A(x,y*(1-.08*abs(x)/L),z+rise+zz) for y,zz in((-.42,-.32),(-.36,-.05),(-.12,.18),(.12,.18),(.36,-.05),(.42,-.32))] for x in np.linspace(-L*.32,L*.32,9)],'thatch',us=.45,smooth=60,fix=True)
    for x in np.linspace(-L*.27,L*.27,6): o.beam((x-.10,-.42,z+rise-.18),(x+.02,.05,z+rise+.34),.07,.07,'wood_dark',n=2); o.beam((x+.10,.42,z+rise-.18),(x-.02,-.05,z+rise+.34),.07,.07,'wood_dark',n=2)
def house(name,L,D,seed,door=1,hole=None,front_open=0,smithy=False,ruin=0):
    """Крестьянский дом: каркас, глина и доски, веранда, раздвижные рамы. Вход со стороны -Y. Пол на .35."""
    o=O(name); r_=np.random.default_rng(seed); fz=.35 if not smithy else .06; H=2.55; nx=int(round(L/1.6)); ny=int(round(D/1.6)); X=np.linspace(-L/2,L/2,nx+1); Y=np.linspace(-D/2,D/2,ny+1); w_=.16
    posts=[(x,y) for x in X for y in(Y[0],Y[-1])]+[(x,y) for x in(X[0],X[-1]) for y in Y[1:-1]]
    for x,y in posts: o.beam((x,y,-.5),(x,y,H+.15),w_,w_,'wood_dark',.02,n=4,rough=.008); o.rock((x,y,.0),(.42,.42,.26),'stone',x*3+y,2)
    for y in(Y[0],Y[-1]): o.beam((X[0]-.3,y,H+.08),(X[-1]+.3,y,H+.08),.18,.24,'wood_dark',n=6); o.beam((X[0],y,fz-.08),(X[-1],y,fz-.08),.14,.16,'wood_dark')
    for x in(X[0],X[-1]): o.beam((x,Y[0]-.3,H+.10),(x,Y[-1]+.3,H+.10),.18,.24,'wood_dark',n=6); o.beam((x,Y[0],fz-.08),(x,Y[-1],fz-.08),.14,.16,'wood_dark')
    for x in X[1:-1]: o.beam((x,Y[0],H+.14),(x,Y[-1],H+.14),.15,.20,'wood_dark')
    if not smithy:
        for k,y in enumerate(np.arange(-D/2+.1,D/2,.24)):
            if ruin and r_.random()<.14: continue
            o.beam((-L/2,y+.02,fz-.03+r_.normal()*.004),(L/2,y+.02,fz-.03+r_.normal()*.004),.225,.045,'wood_floor',.006,n=3)
    def bay(a,b,kind,h0=fz,h1=H-.03):
        a=np.array([*a,0.]); b=np.array([*b,0.]); d=(b-a)/np.linalg.norm(b-a); W=np.linalg.norm(b-a); a=a+d*w_/2; b=b-d*w_/2; W-=w_; n=np.cross(d,A(0,0,1)); m=(a+b)/2
        if kind=='clay':
            R,C=7,7; P=np.array([[a+(b-a)*u+A(0,0,lerp(h0+.75,h1,v))+n*.012*nz(u*4+seed,v*4,a[0]) for u in np.linspace(0,1,C)] for v in np.linspace(0,1,R)]); ho=np.zeros((R,C),bool)
            if ruin and r_.random()<.6: ho[r_.integers(2,5),r_.integers(1,5)]=True; ho[r_.integers(2,5),r_.integers(1,5)]=True
            o.add(grid(P,us=.5,holes=ho),'clay',solid=.07,smooth=40); o.beam(a+A(0,0,h0+.74),b+A(0,0,h0+.74),.09,.09,'wood_dark',n=2); k=int(W/.21)
            for i in range(k): c=a+d*W*(i+.5)/k; o.beam(c+A(0,0,h0),c+A(0,0,h0+.72),W/k*.97,.03,'wood_old',.004,n=2,roll=math.atan2(d[1],d[0])+(PI/2 if abs(d[0])>.5 else 0)*0)
        elif kind in('shoji','shoji_lit'):
            for i in range(2):
                c0,c1=a+d*W*i/2,a+d*W*(i+1)/2; off=n*(.02 if i else -.02); 
                for z in(h0+.03,h0+.5,h1-.05): o.beam(c0+off+A(0,0,z),c1+off+A(0,0,z),.035,.05,'wood_old',.004,n=1,rough=0)
                for q in(0.02,.98): o.beam(lerp(c0,c1,q)+off+A(0,0,h0),lerp(c0,c1,q)+off+A(0,0,h1),.035,.045,'wood_old',.004,n=1,rough=0)
                for q in np.linspace(0,1,5)[1:-1]: o.beam(lerp(c0,c1,q)+off+A(0,0,h0+.5),lerp(c0,c1,q)+off+A(0,0,h1),.014,.014,'wood_old',.002,n=1,rough=0)
                for z in np.linspace(h0+.5,h1-.05,6)[1:-1]: o.beam(c0+off+A(0,0,z),c1+off+A(0,0,z),.014,.014,'wood_old',.002,n=1,rough=0)
                P=np.array([[lerp(c0,c1,u)-n*.012+off+A(0,0,z) for u in np.linspace(0,1,9)] for z in np.linspace(h0+.5,h1-.05,11)]); ho=np.array([[nz(i*2.1+x*.9,y*.8,seed+a[0])>.32 for x in range(9)] for y in range(11)]); o.add(grid(P,us=1,holes=ho),'shoji_lit' if kind.endswith('lit') else 'shoji',smooth=0,out=False); o.add(grid(np.array([[c0+off+A(0,0,h0),c1+off+A(0,0,h0)],[c0+off+A(0,0,h0+.5),c1+off+A(0,0,h0+.5)]])),'wood_old',solid=.012)
        elif kind=='plank':
            k=int(W/.22)
            for i in range(k):
                if ruin and r_.random()<.12: continue
                c=a+d*W*(i+.5)/k; o.beam(c+A(0,0,h0-.05),c+A(0,0,h1-r_.random()*.03),.03,W/k*.97,'wood_old',.004,n=2) if abs(d[1])>.5 else o.beam(c+A(0,0,h0-.05),c+A(0,0,h1-r_.random()*.03),W/k*.97,.03,'wood_old',.004,n=2)
            for z in(h0+.4,h1-.5): o.beam(a+n*.03+A(0,0,z),b+n*.03+A(0,0,z),.03,.06,'wood_dark',.004,n=2)
        if kind!='open': yaw=math.atan2(d[1],d[0]); o.cbox((m[0],m[1],1.3),(W+w_,.16,2.8),yaw)
    dc=nx//2 if door==1 else 0
    for i in range(nx):
        k='open' if (i==dc and door) or front_open>abs(i-dc)-.5 and front_open else ('shoji' if (i+seed)%2 else 'shoji_lit' if seed%2 else 'shoji'); bay((X[i],Y[0]),(X[i+1],Y[0]),k); bay((X[i+1],Y[-1]),(X[i],Y[-1]),'clay' if (i+seed)%3 else 'plank')
    for j in range(ny): bay((X[-1],Y[j]),(X[-1],Y[j+1]),'plank' if (j+seed)%2 else 'clay'); bay((X[0],Y[j+1]),(X[0],Y[j]),'clay' if (j+seed)%2 else 'plank')
    if not smithy: # веранда
        for y in np.arange(-D/2-1.0,-D/2-.05,.22): o.beam((-L/2,y,fz-.05),(L/2,y,fz-.05),.205,.045,'wood_floor',.006,n=4)
        for x in np.linspace(-L/2+.1,L/2-.1,nx+1): o.beam((x,-D/2-.95,-.5),(x,-D/2-.95,fz-.07),.11,.11,'wood_dark',n=1)
        o.beam((-L/2,-D/2-.98,fz-.10),(L/2,-D/2-.98,fz-.10),.09,.10,'wood_dark'); o.slabs([o.slab(A(X[dc]+.8,-D/2-1.35,.06),(.95,.5,.24),'',seed)],'stone')
    thatch(o,L,D,H+.30,D*.52,hole=hole,seed=seed)
    for s in(1,-1): # фронтонные стропила
        for x in np.linspace(-L*.42,L*.42,nx*2): o.beam((x,s*(D/2+.62),H+.02),(x*.8,s*.10,H+.10+D*.50),.06,.08,'wood_dark',n=3)
    for (x,y) in posts: o.ccyl(x,y,.14)
    return o
def boards(): # мостки
    for nm,L in(('pier4',4.),('pier2',2.)):
        o=O(nm); W=1.9; y=-L/2+.11
        while y<L/2:
            b=rng.uniform(.17,.24); 
            if rng.random()>.05: o.beam((-W/2-rng.random()*.10,y+b/2,rng.normal()*.006),(W/2+rng.random()*.10,y+b/2,rng.normal()*.006),b*.95,.05,'wood_wet',.008,n=4,rough=.006)
            y+=b
        for x in(-W*.38,W*.38): o.beam((x,-L/2,-.09),(x,L/2,-.09),.12,.14,'wood_wet')
        for x in(-W/2-.02,W/2+.02):
            for yy in np.linspace(-L/2+.3,L/2-.3,2 if L>3 else 1): h=rng.uniform(.25,.95); o.tube([A(x,yy,-1.6),A(x+rng.normal()*.03,yy,-.2),A(x+rng.normal()*.05,yy,h)],lambda q:.075-.012*q,'wood_wet',9); o.tube([A(x+math.cos(t)*.082,yy+math.sin(t)*.082,-.05+t*.006) for t in np.linspace(0,TAU*3,30)],.011,'rope',5,us=4)
    o=O('boat'); P=[]
    for q in np.linspace(0,1,13): y=-1.9+3.8*q; w=.50*math.sin(min(1,.18+q*1.05)*PI)**.55*(1-.25*q); zr=.18*(abs(2*q-1)**2.5); P.append([A(-w,y,.42+zr),A(-w*.86,y,.16+zr*.8),A(-w*.55,y,.02+zr*.6),A(0,y,-.01+zr*.6),A(w*.55,y,.02+zr*.6),A(w*.86,y,.16+zr*.8),A(w,y,.42+zr)])
    o.add(grid(np.array(P),us=.8),'wood_wet',solid=.035,smooth=30); 
    for q in(.25,.55,.80): y=-1.9+3.8*q; o.beam((-.46,y,.36),(.46,y,.36),.16,.035,'wood_wet',n=2)
    o.beam((-.2,-1.2,.44),(.35,1.5,.52),.035,.05,'wood_old'); o.cbox((0,0,.2),(.9,3.4,.6))
    o=O('polelamp'); o.tube([A(0,0,-1.8),A(.02,0,.8),A(.0,.02,2.5)],lambda q:.055-.015*q,'wood_wet',8); o.beam((0,-.05,2.35),(0,-.62,2.45),.045,.05,'wood_dark'); o.tube([A(0,-.55,2.42),A(0,-.55,2.22)],.006,'rope',5)
    P=[]
    for i in range(13): q=i/12; P.append(ngon(.02+.155*math.sin(PI*(.10+.80*q))**.6+.006*(i%2),18,2.20-.46*q,c=(0,-.55)))
    o.loft(P,'lamp_paper',smooth=60); 
    for z in(2.205,1.735): o.loft([ngon(.095,14,z+d,c=(0,-.55)) for d in(-.012,.012)],'torii_black')
    o.ccyl(0,0,.10)
    o=O('rack'); 
    for x in(-1.2,0,1.2): o.tube([A(x,0,-1.2),A(x+.03,0,1.9)],.045,'wood_wet',8)
    for z in(1.0,1.75): o.tube([A(-1.4,0,z),A(0,.02,z-.03),A(1.4,0,z+.02)],.028,'wood_old',7)
    P=np.array([[A(-1.1+2.1*u,.03+.06*math.sin(u*9+v*3)*v,1.75-1.1*v*(1+.25*math.sin(u*7))) for u in np.linspace(0,1,24)] for v in np.linspace(0,1,14)]); m=o.add(grid(P,us=6),'net',out=False); m.C[:,2]=.3*np.clip((1.75-m.P[:,2]),0,1); o.cbox((0,0,.8),(2.6,.12,2))
def walls():
    o=O('fence') # бамбуковая ограда
    for x in(-1,1): o.tube([A(x,0,-.4),A(x,0,1.15)],.045,'wood_old',8)
    for i in range(17): x=-1+i/8.; h=rng.uniform(.92,1.12); 
    for i in range(19):
        x=-1+2*i/18
        if rng.random()<.08: continue
        o.tube([A(x,.02,-.2),A(x+rng.normal()*.012,.02,.5),A(x+rng.normal()*.02,.02,rng.uniform(.90,1.12))],.019,'bamboo_d',6)
    for z in(.30,.80): o.tube([A(-1.05,-.012,z),A(1.05,-.012,z+.01)],.022,'bamboo_d',6)
    o.cbox((0,0,.5),(2.1,.12,1.4))
    o=O('twall') # храмовая стена с черепичным козырьком
    P=np.array([[A(-1.5+3*u,0,.30+1.75*v) for u in np.linspace(0,1,9)] for v in np.linspace(0,1,7)]); o.add(grid(P,us=.5),'plaster',solid=.36,smooth=40); L=[]
    for r in range(2):
        x=-1.5
        while x<1.49: w=min(rng.uniform(.4,.8),1.5-x); w=1.5-x if 1.5-x-w<.25 else w; L.append(o.slab(A(x+w/2,0,-.12+.28*r),(w-.01,.62,.27),'',x*3+r,(4,3,2))); x+=w
    o.slabs(L,'stone'); 
    for z in(1.0,1.5): o.beam((-1.5,-.19,z),(1.5,-.19,z),.03,.05,'plaster_l',.004,n=2); o.beam((-1.5,.19,z),(1.5,.19,z),.03,.05,'plaster_l',.004,n=2)
    for x in np.linspace(-1.4,1.4,8): o.beam((x,-.45,2.06),(x,.45,2.06),.06,.07,'wood_dark',n=1)
    tiled_roof(o,3.0-.0,.36,2.10,.30,over=.34 if 1 else 0,curve=.2,cols=12,thick=.05); o.cbox((0,0,1),(3.0,.6,2.8))
    o=O('retwall'); L=[]; # подпорная стена из дикого камня
    for r in range(5):
        x=-2.
        while x<1.98: w=min(rng.uniform(.45,.95),2-x); w=2-x if 2-x-w<.3 else w; L.append(o.slab(A(x+w/2,.10*r-.1,-.3+.48*r),(w-.01,.7,.47),'',x*2+r*5,(4,3,3),r=.07,amp=.04)); x+=w
    o.slabs(L,'stone'); o.cbox((0,.1,1),(4,.8,3))
def paving():
    for v in range(3): # участок ступеней 3.24 x .46*4
        o=O('stairs%d'%v); L=[]
        for k in range(4):
            x=-1.62
            while x<1.6: w=min(rng.uniform(.42,.95),1.62-x); w=1.62-x if 1.62-x-w<.25 else w; L.append(o.slab(A(x+w/2,(k+.5)*.46+rng.normal()*.012,(k+1)*.13-.12-.13*.5*0+rng.normal()*.007),(w-.012,.51,.24),'',v*9+k+x,(max(3,int(w/.14)),3,2),r=.035,amp=.022)); x+=w
        o.slabs(L,'stair')
    for v in range(3): # мощение 3.4 x 2
        o=O('pave%d'%v); L=[]; y=-1.
        while y<.98:
            d=min(rng.uniform(.42,.75),1-y); d=1-y if 1-y-d<.3 else d; x=-1.75+rng.uniform(-.2,.1)
            while x<1.65:
                w=rng.uniform(.45,1.0)
                if not(abs(x+w/2)>1.4 and rng.random()<.35): L.append(o.slab(A(x+w/2,y+d/2,-.115+rng.normal()*.014),(w-.022,d-.022,.25),'',v*7+x+y,(max(3,int(w/.16)),max(3,int(d/.16)),2),r=.03,amp=.022))
                x+=w
            y+=d
        o.slabs(L,'stair')
    for v in range(2): # редкие плоские камни тропы
        o=O('steps_f%d'%v); L=[o.slab(A(rng.uniform(-.7,.7),-1+.55*k,-.10),(rng.uniform(.5,.9),rng.uniform(.4,.6),.22),'',k+v*5,(5,4,2),r=.10,amp=.05,yaw=rng.normal()*.4) for k in range(4)]; o.slabs(L,'stair')
def gate(name,W=4.2,H=3.6,doors=True,tile=True):
    o=O(name) # большие ворота с крышей
    for x in(-W/2,W/2):
        for y in(-1.1,1.1): o.loft([ngon(r,18,z,0,.02,(x,y)) for z,r in((-.4,.20),(.0,.20),(H,.185))],'torii_red' if tile else 'wood_dark',us=.8); o.loft([ngon(r,16,z,0,.06,(x,y)) for z,r in((-.5,.36),(.10,.34),(.15,.26))],'stone'); o.ccyl(x,y,.30)
        o.beam((x,-1.5,H-.25),(x,1.5,H-.25),.20,.26,'wood_dark'); o.beam((x,-1.1,.9),(x,1.1,.9),.12,.16,'wood_dark')
        P=np.array([[A(x,-1.0+2.0*u,.15+(H-.6)*v) for u in(0,.5,1)] for v in(0,.5,1)]); o.add(grid(P,us=.6),'wood_old',solid=.05); o.cbox((x,0,1.5),(.25,2.4,3.4))
    for y in(-1.1,0,1.1): o.beam((-W/2-.7,y,H),(W/2+.7,y,H),.24,.30,'wood_dark',n=8)
    for x in np.linspace(-W/2-.4,W/2+.4,9): o.beam((x,-1.75,H+.24),(x,1.75,H+.24),.10,.14,'wood_dark')
    for x in np.linspace(-W/2-.2,W/2+.2,5):
        for y in(-1.1,1.1): o.box((x,y,H+.42),(.34,.34,.14),'torii_red' if tile else 'wood_dark',.03); o.beam((x,y-.42,H+.56),(x,y+.42,H+.56),.12,.14,'torii_red' if tile else 'wood_dark')
    for y in(-1.45,1.45): o.beam((-W/2-1.0,y,H+.72),(W/2+1.0,y,H+.72),.16,.18,'wood_dark',n=8)
    tiled_roof(o,W+1.4,3.0,H+.72,1.45,over=.75)
    if doors:
        for nm,s in((name+'_dl',1),(name+'_dr',-1)): # створки: ось вращения в начале координат
            d=O(nm); w=W/2-.16
            for i in range(5): d.beam((s*w*(i+.5)/5,0,.10),(s*w*(i+.5)/5,0,H-.35),w/5*.98,.07,'wood_dark',.008,n=3)
            for z in(.45,1.6,H-.75): d.beam((s*.02,-.06,z),(s*(w-.02),-.06,z),.05,.16,'iron_w',.006); 
            for z in(.45,1.6,H-.75):
                for i in range(5): d.rock((s*w*(i+.5)/5,-.095,z),(.07,.05,.07),'iron_w',i,1)
            d.beam((s*(w-.35),-.10,1.0),(s*(w-.35),-.10,1.45),.03,.03,'iron_w'); d.cbox((s*w/2,0,1.6),(w,.14,3.3))
def sidegate():
    o=O('sgate')
    for x in(-1.05,1.05): o.beam((x,0,-.5),(x,0,2.7),.18,.18,'wood_dark',.02,n=4); o.rock((x,0,0),(.5,.5,.3),'stone',x,2); o.ccyl(x,0,.16)
    o.beam((-1.5,0,2.55),(1.5,0,2.55),.16,.22,'wood_dark'); tiled_roof(o,2.6,.5,2.68,.42,over=.42,curve=.2,cols=11,thick=.05)
    d=O('sgate_d')
    for i in range(8): d.beam((.10+.24*i,0,.08),(.10+.24*i,0,2.35-.02*(i%3)),.225,.045,'wood_old',.006,n=3)
    for z in(.5,1.75): d.beam((.0,.05,z),(1.9,.05,z),.05,.12,'wood_dark')
    d.beam((.05,.05,.55),(1.85,.05,1.70),.05,.10,'wood_dark'); d.beam((.3,.12,1.15),(1.95,.12,1.15),.08,.10,'wood_dark'); d.cbox((.95,0,1.2),(1.9,.16,2.4))
def temple():
    o=O('hall'); L,D,z0,H=15.,9.5,1.1,4.6; r_=np.random.default_rng(3) # главный зал, внутри свободно, вход со всех сторон фасада
    S=[]
    for r,(e,h) in enumerate(((1.35,-.10),(1.0,.30),(.65,.70))):
        for sx,sy,ax in((0,-1,0),(0,1,0),(-1,0,1),(1,0,1)):
            ln=L+2*e+1.6 if ax==0 else D+2*e+1.6; x=-ln/2
            while x<ln/2-.01: w=min(r_.uniform(.8,1.5),ln/2-x); w=ln/2-x if ln/2-x-w<.4 else w; c=A(x+w/2,sy*(D/2+e+.55),h) if ax==0 else A(sx*(L/2+e+.55),x+w/2,h); S.append(o.slab(c,(w-.01,.5,.42) if ax==0 else (.5,w-.01,.42),'',x+r,(4,3,2),r=.03)); x+=w
    o.slabs(S,'stone')
    for y in np.arange(-D/2-1.1,D/2+1.1,.34): o.beam((-L/2-1.1,y,z0-.05),(L/2+1.1,y,z0-.05),.325,.08,'wood_floor',.008,n=8)
    for x in np.linspace(-L/2,L/2,6):
        for y in np.linspace(-D/2,D/2,4):
            if abs(x)<L/2-.1 and abs(y)<D/2-.1 and abs(x)<2: continue
            o.loft([ngon(r,18,z,0,.01,(x,y)) for z,r in((z0-.6,.24),(z0,.24),(z0+H,.21))],'torii_red',us=.8); o.loft([ngon(r,16,z,0,.0,(x,y)) for z,r in((z0-.02,.36),(z0+.12,.33),(z0+.16,.25))],'stone'); o.ccyl(x,y,.3)
            o.box((x,y,z0+H+.10),(.55,.55,.20),'torii_red',.05)
            for a in((1,0),(0,1)): o.beam((x-a[0]*.75,y-a[1]*.75,z0+H+.30),(x+a[0]*.75,y+a[1]*.75,z0+H+.30),.18,.20,'torii_red')
    for y in np.linspace(-D/2,D/2,4): o.beam((-L/2-.9,y,z0+H-.35),(L/2+.9,y,z0+H-.35),.22,.34,'wood_dark',n=10); o.beam((-L/2-1.2,y,z0+H+.52),(L/2+1.2,y,z0+H+.52),.22,.24,'wood_dark',n=10)
    for x in np.linspace(-L/2,L/2,6): o.beam((x,-D/2-.9,z0+H-.05),(x,D/2+.9,z0+H-.05),.22,.30,'wood_dark',n=8)
    for x in np.linspace(-L/2-1.6,L/2+1.6,30): 
        for s in(1,-1): o.beam((x,s*(D/2-.5),z0+H+.95),(x,s*(D/2+2.3),z0+H+.42),.09,.12,'wood_dark',n=2)
    tiled_roof(o,L+1.5,D+1.0,z0+H+.62,4.6,over=1.9,curve=.75,cols=62,thick=.16)
    for s in(1,-1): P=np.array([[A(s*(L/2+.7),(-1+2*u)*(D/2+.2)*(1-v),z0+H+.6+4.2*v) for u in np.linspace(0,1,9)] for v in np.linspace(0,.97,7)]); o.add(grid(P,us=.6),'wood_old',solid=.08)
    X=np.linspace(-L/2,L/2,6); # задняя стена и бока
    for i in(0,1,3,4): P=np.array([[A(lerp(X[i],X[i+1],u),D/2,z0+(H-.4)*v) for u in np.linspace(0,1,5)] for v in np.linspace(0,1,5)]); o.add(grid(P,us=.5),'plaster',solid=.12); o.cbox(((X[i]+X[i+1])/2,D/2,3),(3.0,.3,5))
    for s in(1,-1): P=np.array([[A(s*L/2,-D/2+D*u,z0+(H-.4)*v) for u in np.linspace(0,1,9)] for v in np.linspace(0,1,5)]); o.add(grid(P,us=.5),'plaster',solid=.12); o.cbox((s*L/2,0,3),(.3,D,5))
    o=O('incense') # большая курильница
    o.loft([ngon(r,28,z) for z,r in((.42,.30),(.46,.50),(.70,.64),(.95,.62),(1.00,.70),(1.06,.70),(1.06,.60),(.98,.52))],'bronze',cap=False,smooth=40,solid=0,fix=True); o.loft([ngon(.55,24,z) for z in(.90,.97)],'ash')
    for k in range(3): a=k/3*TAU; o.tube([A(math.cos(a)*.62,math.sin(a)*.62,-.1),A(math.cos(a)*.70,math.sin(a)*.70,.12),A(math.cos(a)*.48,math.sin(a)*.48,.55)],lambda q:.10-.03*q,'bronze',9)
    for s in(1,-1): o.tube([A(s*.68,0,.98)+A(s*.16*math.sin(q),0,.24*(1-math.cos(q))*.5) for q in np.linspace(0,PI,10)],.035,'bronze',8)
    for k in range(9): a=rng.random()*TAU; r=rng.random()*.4; o.tube([A(math.cos(a)*r,math.sin(a)*r,.95),A(math.cos(a)*r+.01,math.sin(a)*r,1.02+.16*rng.random())],.006,'coal',5)
    o.ccyl(0,0,.72,1.3)
def belltower():
    o=O('belltower'); S=[]; Wd=3.1
    for r in range(3):
        for sx,sy,ax in((0,-1,0),(0,1,0),(-1,0,1),(1,0,1)):
            e=Wd-.12*r; x=-e
            while x<e-.01: w=min(rng.uniform(.6,1.2),e-x); w=e-x if e-x-w<.3 else w; c=A(x+w/2,sy*(e-.25),-1.0+.42*r) if ax==0 else A(sx*(e-.25),x+w/2,-1.0+.42*r); S.append(o.slab(c,(w-.01,.55,.41) if ax==0 else (.55,w-.01,.41),'',x+r*3,(4,3,2),r=.05,amp=.03)); x+=w
    for x in np.arange(-2.5,2.6,.98):
        for y in np.arange(-2.5,2.6,.98): S.append(o.slab(A(x,y,-.10),(.97,.97,.22),'',x*3+y,(4,4,2)))
    o.slabs(S,'stone')
    for x in(-1.75,1.75):
        for y in(-1.75,1.75): o.loft([ngon(r,18,z,0,.02,(x*(1-.045*z/4),y*(1-.045*z/4))) for z,r in((0,.24),(2,.21),(4.2,.19))],'wood_dark',us=.8); o.loft([ngon(r,16,z,0,.05,(x,y)) for z,r in((-.05,.40),(.10,.38),(.16,.27))],'stone'); o.ccyl(x,y,.3)
    for z in(3.0,3.75):
        for s in(-1,1): k=1-.045*z/4; o.beam((-2.3,s*1.75*k,z),(2.3,s*1.75*k,z),.15,.24,'wood_dark'); o.beam((s*1.75*k,-2.3,z+.1),(s*1.75*k,2.3,z+.1),.15,.24,'wood_dark')
    o.beam((-2.0,0,4.02),(2.0,0,4.02),.30,.36,'wood_dark',.03)
    for x in np.linspace(-1.7,1.7,4):
        for s in(-1,1): o.box((x,s*1.68,4.10),(.36,.36,.16),'wood_dark',.03); o.beam((x,s*1.68-.5,4.27),(x,s*1.68+.5,4.27),.13,.16,'wood_dark')
    P=[]; C=72; t=np.arange(C)/C*4; k=t.astype(int); f=t-k; cr=np.array([(-1,-1),(1,-1),(1,1),(-1,1)],float); b=cr[k%4]*(1-f)[:,None]+cr[(k+1)%4]*f[:,None]; cor=np.minimum(np.abs(b[:,0]),np.abs(b[:,1]))**4
    for q in np.linspace(0,1,14): hw=3.6*(1-q)+.02+1.25*q; hd=3.4*(1-q)+.05; fr=(t*9)%1; ro=.04*np.maximum(0,np.cos((fr-.5)*PI*2.2))**.7; P.append(np.stack([b[:,0]*hw,b[:,1]*hd,4.30+2.5*q**1.5+.60*cor*(1-q)**2+ro*(1-q*.4)],-1))
    P=[P[0]+A(0,0,-.20)]+P; o.loft(P,'tile',us=.5,smooth=50); o.loft([[A(x,y,6.72+z+.22*abs(x/1.55)**3) for y,z in((-.18,0),(.18,0),(.16,.30),(.06,.44),(-.06,.44),(-.16,.30))] for x in np.linspace(-1.6,1.6,10)],'tile',smooth=40,fix=True)
    for a in np.linspace(-3.0,3.0,16): 
        for s in(1,-1): o.beam((a,s*1.6,4.62),(a,s*3.35,4.24),.08,.10,'wood_dark',n=2); o.beam((s*1.6,a,4.62),(s*3.55,a,4.24),.08,.10,'wood_dark',n=2)
    o=O('bell'); prof=((0,.80),(.05,.83),(.12,.80),(.20,.775),(.55,.735),(.60,.75),(.65,.735),(1.10,.69),(1.15,.705),(1.20,.69),(1.45,.65),(1.62,.56),(1.74,.36),(1.78,.10)); o.loft([ngon(r,44,z) for z,r in prof]+[],'bronze',cap=True,smooth=36,us=.7)
    for i in range(4): # ряды шипов и поясов
        a0=i/4*TAU
        for r in range(3):
            for c in range(5): a=a0+.28+c*.20; z=1.25+.095*r; rr=.675-.02*r; o.rock((math.cos(a)*rr,math.sin(a)*rr,z),(.055,.055,.055),'bronze',c,1)
        o.tube([A(math.cos(a0)*r*1.004,math.sin(a0)*r*1.004,z) for z,r in prof[3:11]],.016,'bronze',6)
    o.tube([A(math.cos(q)*.17,0,1.80+.17*math.sin(q)) for q in np.linspace(-.3,PI+.3,16)],.050,'bronze',9)
    for a in(0,PI): c=A(math.cos(a-PI/2)*.765,math.sin(a-PI/2)*.765,.34); o.loft([[c+A(math.cos(t)*r,-abs(d),math.sin(t)*r) if a==0 else c+A(math.cos(t)*r,abs(d),math.sin(t)*r) for t in np.arange(14)/14*TAU] for d,r in((-.0,.11),(.035,.10),(.045,.06))],'bronze',fix=True)
    o=O('shumoku'); o.loft([[A(p[0],y,p[1]) for p in[(math.cos(t)*r,math.sin(t)*r) for t in np.arange(16)/16*TAU]] for y,r in((-1.25,.13),(-1.22,.15),(1.20,.14),(1.25,.12))],'wood_old',us=1,fix=True) # бревно-било
    for y in(-.75,.75): o.tube([A(math.cos(q)*.155,y,math.sin(q)*.155) for q in np.linspace(0,TAU,16)],.022,'rope',6)
    o=O('cutrope'); o.tube([A(0,0,0),A(.01,0,-.35),A(.02,.01,-.62)],.028,'rope',8,us=3); [o.tube([A(.02,.01,-.60),A(.02+.05*rng.normal(),.05*rng.normal(),-.70-.08*rng.random())],.006,'rope',4,us=3) for _ in range(14)]
    o=O('rope_l'); o.tube([A(0,0,0),A(0,0,-1.62)],.026,'rope',8,us=3)
def props():
    o=O('anvil'); o.loft([ngon(r,14,z,0,.05) for z,r in((-.2,.30),(.0,.29),(.42,.26),(.44,.22))],'bark_m',us=1); o.box((0,0,.53),(.50,.18,.18),'iron_w',.02); o.ccyl(0,0,.32,.7)
    o=O('forge'); S=[]
    for r in range(3):
        for sx,sy,ax,ln in((0,-.55,0,1.7),(0,.55,0,1.7),(-.75,0,1,.75),(.75,0,1,.75)):
            x=-ln/2
            while x<ln/2-.01: w=min(rng.uniform(.3,.55),ln/2-x); w=ln/2-x if ln/2-x-w<.15 else w; S.append(o.slab(A(x+w/2,sy,.1+.24*r) if ax==0 else A(sx,x+w/2,.1+.24*r),(w-.01,.30,.235) if ax==0 else (.30,w-.01,.235),'',x+r*3,(3,3,2),r=.03)); x+=w
    o.slabs(S,'stone'); o.box((0,0,.42),(1.3,.9,.5),'coal',.05); [o.rock((rng.uniform(-.45,.45),rng.uniform(-.28,.28),.70),(.14,.12,.10),'coal_hot',k,1) for k in range(26)]; o.box((-1.25,0,.45),(.75,.5,.8),'wood_dark',.02); o.tube([A(-.88,0,.45),A(-.6,0,.52)],.05,'iron_w',8); o.cbox((-.2,0,.5),(2.6,1.35,1.2))
    o=O('swordrack'); 
    for x in(-.5,.5): o.beam((x,0,0),(x,0,1.1),.06,.10,'wood_dark'); o.beam((x,-.2,.03),(x,.2,.03),.08,.07,'wood_dark')
    for z in(.35,.65,.95): o.beam((-.5,-.03,z-.03),(.5,-.03,z-.03),.03,.05,'wood_dark'); o.tube([A(-.62,-.09,z+.03),A(0,-.09,z+.055),A(.60,-.09,z+.02)],.019,'saya',10,.72)
    o.cbox((0,0,.5),(1.1,.35,1.2))
    o=O('altar'); o.box((0,0,.35),(1.6,.6,.08),'wood_dark'); [o.beam((x,y,-.1),(x,y,.33),.07,.07,'wood_dark') for x in(-.7,.7) for y in(-.2,.2)]; o.box((0,.1,.62),(.7,.35,.05),'wood_dark'); [o.beam((x,.1,.39),(x,.1,.6),.05,.05,'wood_dark') for x in(-.3,.3)]
    for x in(-.55,.55): o.loft([ngon(r,10,z,c=(x,-.05)) for z,r in((.39,.05),(.42,.03),(.55,.02),(.56,.035))],'bronze'); o.loft([ngon(r,8,z,c=(x,-.05)) for z,r in((.56,.016),(.68,.014))],'wax'); o.loft([ngon(r,6,z,c=(x,-.05)) for z,r in((.68,.006),(.70,.012),(.74,.001))],'flame')
    o.loft([ngon(r,14,z,c=(0,-.10)) for z,r in((.39,.09),(.44,.12),(.47,.115))],'bronze'); o.cbox((0,0,.4),(1.6,.6,.8))
    o=O('candles'); 
    for k in range(9): a=rng.random()*TAU; r=.30*rng.random(); h=rng.uniform(.05,.20); c=(math.cos(a)*r,math.sin(a)*r); q=rng.uniform(.014,.024); o.loft([ngon(q*m,9,z,0,.15,c,k) for z,m in((-.01,1.7),(.012,1.25),(.03,1),(h,.92),(h+.004,.5))],'wax'); o.loft([ngon(m,6,h+z,c=c) for z,m in((.004,.004),(.020,.011),(.055,.0008))],'flame')
    o=O('banner'); o.tube([A(0,0,-.5),A(.02,0,1.8),A(.0,0,3.9)],lambda q:.034-.010*q,'bamboo_d',7); o.tube([A(-.04,0,3.75),A(.75,0,3.78)],.014,'bamboo_d',6); P=np.array([[A(.04+.66*u,.05*math.sin(u*5+v*7)*v,3.74-2.7*v-(.25*nz(u*6,3,1)+.2*nz(u*17,1,1))*(v>.99)) for u in np.linspace(0,1,9)] for v in np.linspace(0,1,24)]); ho=np.array([[nz(u*.7,v*.3,4)>.38 and v>8 for u in range(9)] for v in range(24)]); m=o.add(grid(P,us=1,holes=ho),'banner',out=False); m.C[:,2]=.9*np.clip((m.P[:,0]-.02)/.7,0,1); o.ccyl(0,0,.07)
    o=O('biwa'); P=[]; # лютня сказительницы
    for z,w,d in((0,.02,.02),(.04,.13,.05),(.14,.185,.075),(.26,.165,.07),(.38,.10,.05),(.47,.045,.032),(.50,.022,.024),(.80,.018,.020)): P.append([A(math.cos(t)*w,max(-.012,math.sin(t)*d) ,z) for t in np.arange(18)/18*TAU])
    o.loft(P,'torii_black',smooth=50); o.beam((0,.01,.80),(0,.14,.86),.03,.03,'torii_black',.004); [o.tube([A(x,-.016,.10),A(x*.6,-.022,.80)],.0010,'paper',3) for x in(-.018,-.006,.006,.018)]; o.box((0,-.018,.11),(.10,.012,.012),'wood_dark',.002,n=1)
    o=O('bundle'); [o.tube([A(rng.normal()*.05,rng.normal()*.05,0),A(rng.normal()*.09,rng.normal()*.09,.55),A(rng.normal()*.2,rng.normal()*.2,1.0)],.012,'thatch',4,us=2) for _ in range(40)]; o.tube([A(math.cos(t)*.10,math.sin(t)*.10,.5) for t in np.linspace(0,TAU,14)],.018,'rope',6)
def build(only=None):
    fs=dict(torii0=lambda:torii('torii0',0),torii1=lambda:torii('torii1',5,small=True),torii2=lambda:torii('torii2',9,broken=1),shimenawa=shimenawa,lantern0=lambda:lantern('lantern0',0),lantern1=lambda:lantern('lantern1',4),lanternb=lambda:lantern('lanternb',7,True),graves=graves,brazier=brazier,
      cedars=lambda:[cedar_near('cedar_n%d'%i,i) for i in range(3)]+[cedar('cedar_f%d'%i,i+5,13+3*i,.24,1.6+i,Lb=2.6) for i in range(2)]+[cedar('pine_s%d'%i,i+8,8+4*i,.20,1.2,True,Lb=2.3) for i in range(2)],maples=lambda:[maple('maple0',1),maple('maple1',5,1.35),maple('maple2',11,.8),maple('maple3',17,1.7)],bamboo=lambda:[bamboo('bamboo%d'%i,i+1,(9,6,12)[i],(1.3,.8,1.8)[i]) for i in range(3)],dead=deadtree,
      house0=lambda:house('house0',6.4,4.8,1,hole=(1.6,-1.,.9),ruin=1),house1=lambda:house('house1',8.0,4.8,2,ruin=1),house2=lambda:house('house2',4.8,4.8,3),smithy=lambda:house('smithy',6.4,4.8,4,front_open=1.5,smithy=True),boards=boards,walls=walls,paving=paving,gate=lambda:gate('gate'),tgate=lambda:gate('tgate',4.6,3.8,False),sidegate=sidegate,temple=temple,belltower=belltower,props=props)
    from kit import GLB; import time
    names=only or list(fs); jp=G+'/../tools/out/kit.json'; js=json.load(open(jp)) if os.path.exists(jp) else {}
    for f in names:
        t=time.time(); reset(); KIT.clear(); global rng; rng=np.random.default_rng(abs(hash(f))%1000 if 0 else sum(map(ord,f))); fs[f]()
        for n,o in KIT.items():
            solid=[p for p in o.p if not p.mat.startswith('lf_')]; lf=[p for p in o.p if p.mat.startswith('lf_')]
            big=n in('hall','belltower','gate','tgate') or n.startswith(('house','smithy')); 
            if solid: bake_ao(solid,rays=12 if big else 16,dist=1.1 if big else .5)
            for p in lf: c=p.P.mean(0); p.C[:,0]=np.clip(.45+.55*(np.linalg.norm(p.P[:,:2],axis=1)/2.2),0,1); p.C[:,1]=0
            g=GLB(); g.mesh(n,o.p); g.save(f'{G}/../tools/out/kit/{n}.glb'); V=np.concatenate([p.P for p in o.p]); js[n]=dict(col=o.c,tris=tris(o.p),lo=V.min(0).round(3).tolist(),hi=V.max(0).round(3).tolist(),mats=sorted({p.mat for p in o.p}))
            print(n,js[n]['tris'],js[n]['mats'],flush=True)
        print(f,'%.1fs'%(time.time()-t),flush=True)
        import fcntl
        with open(jp+'.lock','w') as lk:
            fcntl.flock(lk,fcntl.LOCK_EX); old=json.load(open(jp)) if os.path.exists(jp) else {}; old.update({n:js[n] for n in KIT}); json.dump(old,open(jp,'w'))
if __name__=='__main__': os.makedirs(G+'/../tools/out/kit',exist_ok=True); build(sys.argv[1].split(',') if len(sys.argv)>1 else None)
