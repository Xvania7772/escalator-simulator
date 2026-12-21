"""Оружие: клинок вдоль +Z, начало координат в точке хвата, лезвие в сторону +X. venv/bin/python weapons.py <out.glb>"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import *
rng=np.random.default_rng(5); W={}
class S:
    def __init__(s,n): s.p=[]; W[n]=s
    def add(s,g,mat,**kw): V,F,U=g; p=Part(V,F,U,mat,fix=kw.pop('fix',True),**kw); p.C[:,3]=rng.random(); s.p.append(p); return p
    def tube(s,path,r,mat,n=8,flat=1.,us=4.,**kw): return s.add(grid(tubeP(path,r,n,flat),True,True,us),mat,**kw)
    def ball(s,c,r,mat): s.add(grid(np.array([ring((0,0,0),r*math.sin(q),r*math.sin(q),14,z=r*math.cos(q)) for q in np.linspace(.08,PI-.08,9)])[::-1]+c,True,True,3),mat)
def blade(s,z0,L,w=.030,t=.0062,sori=.017,mat='blade',nick=0,kissaki=.045,n=48,x0=0,taper=.72,wob=0):
    """Изогнутый клинок с ребром (синоги): обух, ребро, лезвие. UV: v вдоль, u от обуха (0) к лезвию (1)."""
    P=[];UV=[]
    for i in range(n+1):
        q=i/n; z=z0+L*q; ww=w*lerp(1,taper,q); c=-sori*L*4*(q*(1-q))*-1; c=x0+sori*L*(4*(q-.5)**2-1)*-1*-1; tt=t*lerp(1,.7,q); k=1.
        if L*(1-q)<kissaki: k=max(.02,(L*(1-q)/kissaki)**.62)
        c+=wob*nz(q*6,3,1); ed=ww*k-ww*.42; ni=nick*max(0,nz(q*37,1,7)-.25)*w*.9+nick*.25*w*max(0,nz(q*90,2,1)); bk=-ww*.58+ (ww*.0)*(1-k); sh=bk+(ed-bk)*.30
        row=[(bk,0.0),(bk+.0012,tt*.36),(sh,tt*.5),(ed-(ed-sh)*.38,tt*.27),(ed-ni,0),(ed-(ed-sh)*.38,-tt*.27),(sh,-tt*.5),(bk+.0012,-tt*.36)]; P.append([A(c+x,y,z) for x,y in row]); UV.append([(max(0,min(1,(x-bk)/(ww+1e-6))),q*L*4) for x,y in row]+[(0,q*L*4)])
    s.add(grid(np.array(P),True,True,uv=np.array(UV)),mat,smooth=16)
def hilt(s,z0,z1,r=.0150,mat='tsuka',flat=.72,wrap='tsuka_ito',pommel='gold'):
    """Рукоять: кожа ската и перекрестья шнура."""
    n=22; s.add(grid(np.array([ring((0,0,0),r*(1-.10*math.sin(q*PI))*1.12,r*flat*(1-.10*math.sin(q*PI)),16,z=lerp(z0,z1,q)) for q in np.linspace(0,1,10)]),True,True,6),'same')
    L=z1-z0; turns=max(4,int(L/.021))
    for d in(1,-1):
        for ph in(0,PI):
            q=np.linspace(0,1,turns*10+1); a=ph+d*q*turns*PI*.5; rr=(r+.0016+.0009*np.abs(np.sin(a)))*(1-.10*np.sin(q*PI)); s.tube(np.stack([np.cos(a)*rr*1.12,np.sin(a)*rr*flat,z0+L*q],-1),.0036,wrap,5,.55,8)
    s.add(grid(np.array([ring((0,0,0),r*1.22,r*flat*1.2,18,z=z) for z in(z0-.012,z0-.008,z0+.006)]),True,True),pommel,bevel=.0015); s.add(grid(np.array([ring((0,0,0),r*1.22,r*flat*1.2,18,z=z) for z in(z1-.006,z1+.010)]),True,True),pommel,bevel=.0015)
    for x in(1,-1): s.tube([A(.002,x*r*flat*1.05,(z0+z1)/2-.02),A(-.002,x*r*flat*1.05,(z0+z1)/2+.02)],.0036,'gold',6)
def tsuba(s,z,R=.036,mat='iron',kind=0):
    C=40; t=np.arange(C)/C*TAU; r=R*(1+(.05*np.cos(t*4) if kind==0 else .10*np.abs(np.cos(t*3)) if kind==1 else .03*np.cos(t*8)))
    f=lambda k,zz:np.stack([np.cos(t)*r*k,np.sin(t)*r*k,np.full(C,z+zz)],-1); s.add(grid(np.array([f(.35,-.003),f(.9,-.0026),f(1.,-.0032),f(1.,.0032),f(.9,.0026),f(.35,.003)]),True,True,4),mat,smooth=35); s.tube(np.concatenate([f(.98,0),f(.98,0)[:1]]),.0040,'gold' if kind!=2 else mat,6)
    s.add(grid(np.array([ring((-.001,0,0),.019,.0085,14,z=z+d) for d in(-.006,.024)]),True,True),'gold')
def habaki(s,z): s.add(grid(np.array([ring((0,0,0),.0195*k,.0062*k,12,z=z+d,p=.8) for d,k in((.0,1),(.026,.97))]),True,True),'gold')
def shaft(s,z0,z1,r,mat='shaft',n=12): 
    s.add(grid(np.array([ring((.0015*nz(q*5,1,1),.0015*nz(q*5,2,1),0),r,r*.86,n,z=lerp(z0,z1,q)) for q in np.linspace(0,1,14)]),True,True,3),mat)
def bands(s,zs,r,mat='gold',h=.008):
    for z in zs: s.add(grid(np.array([ring((0,0,0),r*1.12,r*.98,14,z=z+d) for d in(-h,h)]),True,True),mat,bevel=.0012)
def build(out):
    reset()
    s=S('katana'); hilt(s,-.265,.055); tsuba(s,.068); habaki(s,.072); blade(s,.080,.74); 
    s=S('naginata'); shaft(s,-.80,.74,.0145,'shaft'); bands(s,(-.795,-.3,.2,.60,.66,.72),.0150); tsuba(s,.735,.026); blade(s,.75,.52,.042,.0072,.045,kissaki=.09,taper=.95); s.tube([A(-.012,0,.70)+A(-.018*math.sin(q*3),.0,-.16*q) for q in np.linspace(0,1,9)],lambda q:.006+.008*q,'cord',7)
    for z in(-.12,.12): s.tube([A(math.cos(a)*.0165,math.sin(a)*.0145,z+a*.0048) for a in np.linspace(-TAU*3,TAU*3,70)],.0034,'cord',5)
    for n in('twin_r','twin_l'): s=S(n); hilt(s,-.115,.05,.0140); tsuba(s,.060,.030,kind=1); habaki(s,.064); blade(s,.072,.50,.031,.0064,.012)
    # ржавые мечи и копья
    s=S('rusty'); hilt(s,-.20,.05,.0145,wrap='wrap',pommel='iron'); tsuba(s,.062,.034,kind=2); blade(s,.072,.66,.032,.0066,.016,'blade_rust',nick=.8)
    s=S('yari'); shaft(s,-.95,1.05,.0150,'shaft_old'); bands(s,(-.94,.70,.80,.90,1.03),.0155,'iron'); P=[]
    for z,w,t in((1.05,.007,.007),(1.10,.009,.008),(1.12,.020,.0085),(1.16,.017,.008),(1.40,.012,.0065),(1.47,.0008,.0008)): P.append([A(w,0,z),A(0,t,z),A(-w,0,z),A(0,-t,z)])
    s.add(grid(np.array(P),True,True,uv=np.array([[(c/4,r) for c in range(5)] for r in range(6)])),'blade_rust',smooth=15)
    for x in(1,-1): P=[[A(x*(.012+.115*q),y*(1-q*.8),1.125+.035*q*q+z*(1-q*.85)) for y,z in((.007,0),(0,.012),(-.007,0),(0,-.012))] for q in np.linspace(0,1,7)]; s.add(grid(np.array(P),True,True),'blade_rust',smooth=15)
    s.tube([A(.017,0,.99)+A(.03*math.sin(q*4),.0,-.20*q) for q in np.linspace(0,1,9)],lambda q:.005+.010*q,'cord',7)
    # железная палица пустого доспеха
    s=S('kanabo'); n=9; s.add(grid(np.array([ring((0,0,0),r,r,8,z=z,rot=PI/8) for z,r in((-.30,.024),(-.27,.026),(-.02,.020),(.10,.024),(.20,.034),(.80,.062),(1.02,.068),(1.05,.050))]),True,True,2),'iron',smooth=25,bevel=.003)
    for i in range(8):
        a=i/8*TAU
        for j in range(n): z=.26+j*.088+(i%2)*.03; r=interp(z,[.2,.8,1.02],[.034,.060,.066]); c=A(math.cos(a)*r*.95,math.sin(a)*r*.95,z); s.add(grid(np.array([c+A(math.cos(a),math.sin(a),0)*h+np.stack([-math.sin(a)*np.cos(q)*w_,math.cos(a)*np.cos(q)*w_,np.sin(q)*w_],-1) for h,w_ in((0,.0125),(.010,.0105),(.024,.0025)) for q in[np.arange(6)/6*TAU]]),True,True),'steel',smooth=30)
    bands(s,(-.29,-.03,.14,1.0),.030,'gold'); s.tube([A(math.cos(a)*.0245,math.sin(a)*.0245,-.25+a*.0052) for a in np.linspace(0,TAU*7,120)],.0042,'wrap',5)
    s.tube([A(0,0,-.31)+A(.030*math.cos(a),0,-.030+.030*math.sin(a)) for a in np.linspace(0,TAU,18)],.0055,'iron',6)
    # лук и стрела
    s=S('bow'); q=np.linspace(0,1,60); z=-.72+2.02*q; x=.05-.34*np.sin(q*PI)**.8*(1)+.09*np.sin(q*TAU*1.)*0+.055*np.cos(q*TAU*2-.4)*np.sin(q*PI); x-=np.interp(0,z,x); s.tube(np.stack([-x*0+(x),0*q,z],-1),lambda k:.0125*(1-.35*abs(2*k-1)**2),'shaft',8,.62); s.meta=dict(top=[float(x[-1]),0,float(z[-1])],bot=[float(x[0]),0,float(z[0])])
    for k in(6,12,18,24,36,42,48,54): c=np.array([x[k],0,z[k]]); s.tube([c-A(0,0,.012),c+A(0,0,.012)],.0140,'cord' if k in(24,18) else 'gold',8)
    s.tube([A(0,0,-.05),A(0,0,.06)],.0165,'wrap',8)
    s=S('arrow'); s.tube([A(0,0,-.42),A(0,0,.42)],.0045,'shaft',6); s.add(grid(np.array([[A(w,0,z),A(0,w*.5,z),A(-w,0,z),A(0,-w*.5,z)] for z,w in((.42,.004),(.44,.012),(.50,.0004))]),True,True),'blade_rust',smooth=10)
    for k in range(3): a=k/3*TAU; d=A(math.cos(a),math.sin(a),0); s.add(grid(np.array([[d*.004+A(0,0,-.40),d*.004+A(0,0,-.26)],[d*.026+A(0,0,-.42),d*.018+A(0,0,-.29)]])),'feather',fix=False)
    # одати стража, клинки невесты, горящий клинок последнего
    s=S('odachi'); hilt(s,-.44,.06,.0185,wrap='wrap',pommel='iron'); tsuba(s,.076,.050,kind=1); habaki(s,.080); blade(s,.088,1.30,.046,.0095,.020,'blade_old',nick=.35,kissaki=.09); s.tube([A(math.cos(a)*.0255,math.sin(a)*.0125,.12+a*.0030) for a in np.linspace(0,TAU*9,150)],.0046,'rope',6)
    for i in range(5): s.add(grid(np.array([[A(.03+w*.5,.013+.002*i,z),A(.03-w*.5,.013,z)] for z,w in((.30-.03*i,.045),(.22-.03*i,.045),(.14-.03*i,.03))])),'paper',fix=False)
    for n in('bride_r','bride_l'): s=S(n); hilt(s,-.13,.05,.0140,wrap='bride_ito',pommel='silver'); tsuba(s,.062,.030,'silver',1); blade(s,.072,.62,.034,.0066,.036,'blade_wet',kissaki=.10,taper=.9)
    s=S('katana_b'); hilt(s,-.265,.055,wrap='wrap'); tsuba(s,.068,kind=2); habaki(s,.072); blade(s,.080,.80,.032,mat='blade_b',nick=.25)
    s=S('saw'); 
    s=S('hammer'); shaft(s,-.18,.20,.0125,'shaft_old'); s.add(grid(np.array([[A(x,y*.030,z*.028+.215) for y,z in((-1,-1),(1,-1),(1,1),(-1,1))] for x in(-.075,-.07,.05,.06)]),True,True),'iron',bevel=.005)
    del W['saw']; g=GLB(); x=0; meta={}
    for n,s in W.items():
        bake_ao(s.p,rays=16,dist=.05,ground=False); g.mesh(n,s.p,loc=(x,0,0)); x+=.5; z=[p.P[:,2] for p in s.p if p.mat.startswith('blade')]; meta[n]=dict(base=float(min(a.min() for a in z)) if z else .2,tip=float(max(a.max() for a in z)) if z else float(max(p.P[:,2].max() for p in s.p)),**getattr(s,'meta',{})); print(n,tris(s.p),{p.mat for p in s.p})
    g.save(out); json.dump(meta,open(out.replace('.glb','.json'),'w'))
build(sys.argv[1])
