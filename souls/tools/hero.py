"""Безымянный. venv/bin/python hero.py <out.glb> [fast]"""
import time as _t; _T0=_t.time()
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from body import *
from scipy.spatial import cKDTree
def gw(P0,W): # веса с исходной сетки по ближайшей точке
    T=cKDTree(P0.reshape(-1,3)); f={k:np.asarray(v,float).reshape(-1) for k,v in W.items()}
    return lambda P:(lambda i:{k:v[i] for k,v in f.items()})(T.query(P)[1])
def sheet_w(names,R,C,tc,v0=.08,parent='chest',tp=None):
    """Веса полотна: столбцы-цепочки names[c][i] в положениях tc, вдоль цепочки по v."""
    v=np.linspace(0,1,R)[:,None]*np.ones((1,C)); t=np.linspace(0,1,C)[None]*np.ones((R,1)); W={}; tc=np.asarray(tc); n=len(names[0])
    top=1-ss(v0*.4,v0*1.6,v); W[parent]=top; s=np.clip((v-v0)/(1-v0),0,1)*n
    for c,ns in enumerate(names):
        l=tc[c-1] if c else -1e3; r=tc[c+1] if c<len(tc)-1 else 1e3
        wc=np.where(t<tc[c],np.clip((t-l)/(tc[c]-l),0,1) if c else 1.,np.clip((r-t)/(r-tc[c]),0,1) if c<len(tc)-1 else 1.)
        for i,b in enumerate(ns):
            u=ss(i-.35,i+.35,s) if i else 1.; d=1-ss(i+1-.35,i+1.35,s) if i<n-1 else 1.; W[b]=wc*u*d*(1-top)
    return W
def sheet_chain(s,name,P,tc,n,v0=.08,parent='chest',**kw):
    R,C,_=P.shape; out=[]
    for c,t in enumerate(tc):
        k=int(round(t*(C-1))); vs=v0+(1-v0)*np.arange(n+1)/n; w=max(1,C//24); pts=[P[int(round(v*(R-1))),max(0,k-w):k+w+1].mean(0) for v in vs]; out.append(s.chain('%s%d'%(name,c),parent,pts,**kw))
    return out
# ---------- маска
def poly(pts):
    E=[]
    for (x0,y0),(x1,y1) in zip(pts,pts[1:]+pts[:1]): l=math.hypot(x1-x0,y1-y0); E.append(((y1-y0)/l,-(x1-x0)/l,x0,y0))
    return lambda u,v:np.max([a*(u-x)+b*(v-y) for a,b,x,y in E],0)
SH=[poly([(-.18,.99),(-.40,.74),(-.52,.78),(-.9,1.3),(-.2,1.3)]),poly([(-.50,.79),(-.66,.50),(-1.3,.42),(-1.3,1.3),(-.6,1.3)]),poly([(.60,-.20),(.80,-.47),(1.3,-.62),(1.3,.02),(.93,.03)]),poly([(.70,-.86),(.62,-.99),(.9,-1.2),(1.2,-.8)])]
def face_hero(u,v):
    a=np.abs(u); y=.054*a**2.5+.030*np.maximum(0,v)**3+.012*np.maximum(0,-v)**4; g=gs
    y=y-.031*g(u,.085+.085*ss(-.05,.14,-v))*(1-ss(-.12,.40,v)*1)*ss(-.19,-.12,v)
    y-=.0185*g(v-.285-.24*(a-.36),.060)*ss(.02,.14,a)*(1-ss(.72,.98,a)); y+=.021*g(v-.135-.20*(a-.42),.085)*g(a-.42,.24)
    y-=.0135*g(v+.06-.22*(a-.45),.10)*g(a-.54,.20); y+=.0085*g(a-.27-.42*np.maximum(0,-v-.12),.040)*(1-ss(-.20,-.10,v))*ss(-.72,-.62,v)
    y+=.012*g(a-.62,.17)*g(v+.42,.20); y-=.0085*g(v+.385+.5*a*a,.035)*g(u,.26); y-=.0080*g(v+.555+.4*a*a,.045)*g(u,.20); y-=.017*g(v+.83,.13)*g(u,.24); y-=.006*g(u,.05)*g(v-.52,.20)
    y-=.0045*g(v-.42-.12*np.cos(a*5),.018)*g(u,.30)+.0035*g(v-.55-.10*np.cos(a*5),.018)*g(u,.24) # складки гнева на лбу
    return y
def hole_hero(u,v,shards=True):
    a=np.abs(u); eye=(np.hypot((a-.41)/.225,(v-.128-.30*(a-.41))/.050)-1)*.050; m=np.maximum(np.abs(v+.465+.55*a*a)-.013*np.maximum(0,1-(a/.33)**2),a-.33); h=np.minimum(eye,m)
    if shards:
        for f in SH: h=np.minimum(h,f(u,v))
    return h
def mask(s,face,hole,mat='mask',W=.086,H=.128,res=(104,84),zc=-.006,yc=-.116,jaw=.30,eye=(.40,.128),ember='ember',solid=.006,bone='head',hc=None,cord='cord',eyes=True,q=3.4):
    hz=s.N['head'].z; hc=Vector((0,.004,hz+.105)) if hc is None else hc; R,C=res
    def pt(u,v): a=np.abs(u); hw=W*np.maximum(0,1-np.abs(v)**q)**(1/2.2)*(1-jaw*np.maximum(0,-v)**1.5); return np.stack([hw*u,hc.y+yc+face(u,v),hc.z+zc+H*v],-1)
    v,u=np.meshgrid(np.linspace(1,-1,R),np.linspace(-1,1,C),indexing='ij'); u=u.copy();v=v.copy(); st=2/C
    for _ in range(3):
        f=hole(u,v); e=1e-3; gx=(hole(u+e,v)-hole(u-e,v))/(2*e); gy=(hole(u,v+e)-hole(u,v-e))/(2*e); k=gx*gx+gy*gy; m=(np.abs(f)<st*.62)&(k>.05); u=np.where(m,u-f*gx/np.maximum(k,.05),u); v=np.where(m,v-f*gy/np.maximum(k,.05),v); u=np.clip(u,-1,1); v=np.clip(v,-1,1)
    cu=(u[:-1,:-1]+u[1:,1:]+u[1:,:-1]+u[:-1,1:])/4; cv=(v[:-1,:-1]+v[1:,1:]+v[1:,:-1]+v[:-1,1:])/4; ho=hole(cu,cv)<0
    p=s.add(grid(pt(u,v)[:,::-1],holes=ho[:,::-1],uv=np.stack([u*.5+.5,v*.5+.5],-1)[:,::-1]),mat,bone,solid=solid,offset=-1,smooth=60)
    if eyes:
        for x in(1,-1):
            e=pt(np.array(x*eye[0]),np.array(eye[1]))+A(0,.018,0); s.add(grid(np.array([ring((0,0,0),.0085*math.sin(a),.004*math.sin(a),12,z=.0052*math.cos(a)) for a in np.linspace(.1,3.04,7)])+e,True,True),ember,bone)
    if cord:
        for x in(1,-1): c=pt(np.array(x*.95),np.array(.05)); s.tube([c+A(0,-.003,0),c+A(x*.010,.03,.004),A(x*.090,.03,hc.z+.02),A(x*.05,.10,hc.z+.03)],.0042,cord,bone,6)
    return pt
def skull(s,mat='dark',rx=.074,ry=.092,rz=.112,neck=.052):
    hz=s.N['head'].z; hc=A(0,.004,hz+.105); s.add(grid(np.array([ring((0,0,0),rx*math.sin(a),ry*math.sin(a),24,z=rz*math.cos(a)) for a in np.linspace(.05,PI-.05,16)])[::-1]+hc,True,True),mat,'head')
    zs=np.linspace(hz-.13,hz+.06,8); s.add(grid(np.array([ring((0,.010,0),neck+.012*ss(hz-.03,hz-.13,z),neck+.012*ss(hz-.03,hz-.13,z),18,z=z) for z in zs]),True),mat,lambda P:{'head':ss(hz-.06,hz+.04,P[:,2]),'chest':1-ss(hz-.06,hz+.04,P[:,2])}); return hc
def hair(s,hc,n,ang,L,chain=True,r=.0036,mat='hair',seg=9,out=(.010,.055),front=None,wave=.02,bones=3,start=(.03,.09)):
    """Волосы от черепа вниз; дальняя часть — на пружинах."""
    rng=s.rng; it=[]; Lm=0
    for k in range(n):
        a=rng.uniform(*ang); fr=False
        if front and k<front[0]: a=rng.choice([-1,1])*rng.uniform(*front[1])-PI/2; fr=True
        l=rng.uniform(*(front[2] if fr else L)); Lm=max(Lm,l); b=hc+A(math.cos(a)*.080,math.sin(a)*.094,rng.uniform(*start)); ph=rng.random()*2+3*round(a*3); q=np.linspace(0,1,seg); o=out[0]+out[1]*ss(.2,.7,q)*(0.55 if fr else 1)
        it.append((np.stack([b[0]+math.cos(a)*o+wave*np.sin(q*4+ph)*q,b[1]+math.sin(a)*o+wave*np.cos(q*3+ph)*q,b[2]-l*q],-1),lambda x:r*(1-.88*x)))
    hz=s.N['head'].z
    if chain:
        ch=[]
        for c,a in enumerate((PI*.5,PI*.12,PI*.88)): ch.append(s.chain('hair%d'%c,'head',[hc+A(math.cos(a)*(.085+.055*min(1,i/1.5)),math.sin(a)*(.095+.05*min(1,i/1.5)),.0-Lm*.95*i/bones) for i in range(bones+1)],kind='hair'))
        def w(P):
            d=np.clip((hc[2]-P[:,2])/(Lm*.95),0,1)*bones; top=1-ss(0,.9,d); a=np.arctan2(P[:,1]-hc[1],P[:,0]-hc[0]); W={'head':top+(P[:,1]<hc[1]-.03)*(1-top)}; bk=(P[:,1]>=hc[1]-.03)*(1-top); m=ss(PI*.32,PI*.18,a); l=ss(PI*.68,PI*.82,a); cs=(1-m-l,m,l)
            m=1-ss(PI*.18,PI*.32,a); cs=(np.clip(1-m-l,0,1),m,l)
            for c,ns in zip(cs,ch):
                for i,b in enumerate(ns): W[b]=bk*c*(ss(i-.4,i+.4,d) if i else 1)*((1-ss(i+.6,i+1.4,d)) if i<bones-1 else 1)
            return W
    else: w=lambda P:{'head':ss(hz-.10,hz+.04,P[:,2]),'chest':1-ss(hz-.10,hz+.04,P[:,2])}
    s.tubes(it,mat,w,3,flat=.5,us=3,flex=lambda P:.25*ss(hc[2]-.05,hc[2]-.4,P[:,2])*0+.25*np.clip((hc[2]-P[:,2])*2,0,1))
def scarf_tail(s,name,base,L,w0,k,n=7,mat='scarf',direc=(.35,.80),parent='chest',drop=.34):
    P=[]; R,C=44,13
    for i in range(R):
        q=i/(R-1); c=np.array(base)+A(direc[0]*L*q**1.1,direc[1]*L*q-.05*math.sin(q*4+k),-drop*L*q**1.2+.035*math.sin(q*9+k*2)*q); w_=w0*(1+.10*q)*float(ss(-.10,.08,q)); tw=.55+.8*math.sin(q*3.0+k); e=np.linspace(-.5,.5,C); rag=0 if q<.88 else (q-.88)*8*np.array([.10*nz(j*.8,k*3,2)+.05*nz(j*2.3,k,7) for j in range(C)])
        fold=.016*np.sin(e*14+q*7)*(.35+q)+.010*np.sin(e*27+q*3+k); P.append(c+np.stack([e*w_*.25*math.sin(tw)+rag*.6+fold*.3,e*w_*math.sin(tw)*.5+rag+fold,e*w_*math.cos(tw)],-1))
    P=np.array(P); ch=sheet_chain(s,name,P,[.5],n,.02,parent,kind='scarf'); s.add(grid(P,us=3),mat,gw(P,sheet_w(ch,R,C,[.5],.02,parent)),solid=.003,flex=lambda q:.35*np.clip(np.linalg.norm(q-np.array(base),axis=1)/L,0,1)); return P
def hero(out,fast=False,upto=None):
    s=Char('Hero',dict(sho=.85,uarm=.88)); N=s.N; rng=s.rng; hz=N['head'].z; hp=N['hips'].z; chz=N['chest'].z; shz=N['upperarm.l'].z; T=tw(s); ds=.55 if fast else 1
    # ноги: хакама, собранная под коленом
    kz=N['lowerleg.l'].z; ztop=hp+.075; zb=kz-.045; body=s.collider()
    for k in 'lr':
        x=1 if k=='l' else -1; foot(s,k); shin(s,k,top=kz-.03)
        x0=N['upperleg.l'].x; R,C=int(46*ds),int(72*ds); P=[];pin=np.zeros((R,C)); G=None; t=np.arange(C)/C*TAU
        for i in range(R):
            q=i/(R-1); z=ztop-(ztop-zb+.17)*q; rx=interp(q,[0,.15,.6,.9,1],[.100,.124,.150,.150,.125]); f=.012*np.sin(t*9+.8*math.sin(q*3))*math.sin(PI*min(1,q*1.1))+.010*np.sin(t*5+x)*q
            P.append(np.stack([x*(x0+.012*q)+np.cos(t)*(rx+f),-.004+np.sin(t)*(rx*1.10+f),np.full(C,z)],-1))
        P=np.array(P); pin[0]=1; pin[1]=.5; pin[-1]=1; G=P.copy(); r=np.stack([x*x0+np.cos(t)*.062,N['lowerleg.l'].y+.012+np.sin(t)*.068,np.full(C,zb+.004)],-1); G[-1]=r
        Q=drape(P,pin,[body],frames=26 if fast else 46,closed=True,goals=G,stiff=9,bend=.35,mass=.30,dist=.012,press=.9); Q=smooth_grid(Q,1,True)
        s.add(grid(Q,True,us=2.2),'hakama',legw(s,k),smooth=70); s.tube(np.concatenate([r,r[:1]])+A(0,0,.004),.007,'cord','lowerleg.'+k,6,us=5)
    # торс, ворот
    prof=[(hp-.07,.135,.110),(hp+.05,.142,.112),(hp+.15,.138,.106),(chz-.03,.150,.112),(chz+.05,.160,.112),(shz,.150,.098),(shz+.05,.105,.078),(shz+.085,.066,.063)]; z=np.linspace(hp-.07,shz+.085,22); t=np.arange(48)/48*TAU
    s.add(grid(np.array([ring((0,.004,0),interp(a,[p[0] for p in prof],[p[1] for p in prof]),interp(a,[p[0] for p in prof],[p[2] for p in prof]),48,z=a,p=.94) for a in z]),True,us=2.5),'kimono',T)
    for x,o in((1,.0),(-1,.007)):
        P=[]
        for q in np.linspace(0,1,18):
            a=A(np.interp(q,[0,.2,.5,1],[x*.064,x*.058,x*.026,-x*.05]),np.interp(q,[0,.18,.4,1],[.02,-.052,-.098,-.124])-o,lerp(shz+.092,shz-.12,q)); d=A(x*.034,.004+.006*q,.010); P.append([a-d*.5,a-d*.25-A(0,.006,0),a+d*.2-A(0,.007,0),a+d*.5])
        s.add(grid(np.array(P),us=3),'collar',T,solid=.006)
    # руки
    for k in 'lr':
        x=1 if k=='l' else -1; kote(s,k); hand(s,k)
        a,b,c=[s.at(n+k) for n in('upperarm.','lowerarm.','wrist.')]; R,C=int(38*ds),int(52*ds); d=(b-a)/np.linalg.norm(b-a); e=(c-b)/np.linalg.norm(c-b); path=[a-d*.03+A(-x*.02,0,.012),a+d*.05,lerp(a,b,.5),b,b+e*.07]; L=np.linspace(0,1,R); s_=np.cumsum([0]+[np.linalg.norm(path[i+1]-path[i]) for i in range(4)]); s_/=s_[-1]; cen=np.stack([np.interp(L,s_,[p[i] for p in path]) for i in range(3)],-1)
        rr=interp(L,[0,.2,.6,.85,1],[.074,.078,.082,.092,.100]); P=tubeP(cen,rr*(1),C); th=np.arange(C)/C*TAU; P+=(P-cen[:,None])*(.05*np.sin(th*7)[None]*L[:,None])[...,None]
        pin=np.zeros((R,C)); pin[0]=1;pin[1]=.4; Q=drape(P,pin,[body],frames=20 if fast else 34,closed=True,stiff=8,bend=.15,mass=.28,dist=.007); rag=np.array([.016*nz(j*.7,x,3)+.022*nz(j*.23,x,8) for j in range(C)]); Q[-1]+=(Q[-1]-Q[-3])*(rag/.03)[:,None]*.6; Q=smooth_grid(Q,1,True)
        s.add(grid(Q,True,us=2.5),'kimono',armpose(s,k),solid=.004,smooth=70)
    # кираса
    rxb=lambda r:np.interp(r,[0,1,3,6],[.182,.178,.164,.160]); ryb=lambda r:np.interp(r,[0,1,3,6],[.134,.134,.122,.120]); cz=chz+.045
    def chest(t,r):
        a=t*TAU+PI/2; ca,sa=np.cos(a),np.sin(a); bw=.012*math.sin(min(1,r/3.5)*PI)*np.maximum(0,-sa); e=np.stack([rxb(r)*np.sign(ca)*np.abs(ca)**.9,.004+(ryb(r)+bw)*np.sign(sa)*np.abs(sa)**.9,np.full_like(ca,cz)],-1); n=np.stack([ca*.75,sa,np.zeros_like(ca)],-1); return e,n/np.linalg.norm(n,axis=1,keepdims=True)
    dn=lambda t:np.tile(A(0,0,-1),(np.size(t),1)); rows=7; stp=(cz-(hp+.075))/rows
    lamellar(s,chest,dn,rows,26,'lacquer',lambda P:{'spine':1-ss(chz-.05,chz+.03,P[:,2]),'chest':ss(chz-.05,chz+.03,P[:,2])},step=stp,h=stp*1.28)
    X=np.linspace(-1,1,21); 
    for f in(1,-1):
        P=[]
        for z,k,dp in((cz+.105,.098,.108),(cz+.085,.108,.117),(cz+.04,.128,.130),(cz+.0,.150,.139),(cz-.022,.156,.139)): P.append(np.stack([X*k*f,-f*(np.sqrt(np.maximum(0,1-(X*k/.20)**2))*dp+.004)+.004,np.full(21,z)-.012*X**2*(z>cz+.09)],-1))
        s.add(grid(np.array(P)[::-1],us=2.2),'lacquer','chest',solid=.006,bevel=.0016,smooth=40); s.tubes([(np.array(P)[0]+A(0,-f*.004,0),.0040)],'edge','chest',6,flat=1,us=3)
    for x in(1,-1): # лямки и пуговицы
        P=[]
        for q in np.linspace(0,1,14): a=PI*q; c=A(x*(.100+.012*math.sin(a)),-math.cos(a)*.112+.004,cz+.075+.085*math.sin(a)**.8); P.append([c+A(dx,0,-abs(dx)*.12) for dx in(-.024,-.012,0,.012,.024)])
        s.add(grid(np.array(P)[:,::(-1 if x>0 else 1)],us=2),'lacquer','chest',solid=.006,bevel=.0015,fix=True); s.tube([A(x*.100,-.118,cz+.070),A(x*.100,-.128,cz+.070)],.010,'gold','chest',10)
    # набедренные пластины: каждая на своей пружинной кости
    wz=hp+.075
    for i,(a0,w_) in enumerate(((-PI/2-.36,.62),(-PI/2+.36,.62),(-.42,.66),(PI+.42,.66),(.42,.62),(PI-.42,.62),(PI/2,.70))):
        n=s.chain('ks%d'%i,'hips',[A(math.cos(a0)*.165,math.sin(a0)*.130,wz),A(math.cos(a0)*.215,math.sin(a0)*.185,wz-.29)],kind='plate')[0]
        def sk(t,r,a0=a0,w_=w_): a=a0+(t-.5)*w_; return np.stack([np.cos(a)*(.166+.0065*r),np.sin(a)*(.132+.0075*r),np.full_like(a,wz-.012)],-1),np.stack([np.cos(a),np.sin(a),np.zeros_like(a)],-1)
        lamellar(s,sk,dn,5,5,'lacquer',{n:1},step=.053,h=.066,taper=.045)
        s.tubes([([A(math.cos(a)*.170,math.sin(a)*.134,wz+.012),A(math.cos(a)*.182,math.sin(a)*.146,wz-.03)],.0045) for a in(a0-.18,a0+.18)],'cord',{'hips':.5,n:.5},5,us=6)
    # левый наплечник (правый скрыт накидкой)
    k='l'; a=s.at('upperarm.l'); n=s.chain('sode','upperarm.l',[a+A(.035,0,.075),a+A(.150,0,-.215)],kind='plate')[0]
    def sode(t,r): y=(t-.5)*.265; b=(t-.5)*1.7; nn=np.stack([np.full_like(b,1.),np.sin(b)*.65,np.full_like(b,.42)],-1); return np.stack([a[0]+.040+.022*np.cos(b*1.6)+.0*r,.004+y,a[2]+.070-.03*np.abs(2*t-1)**2],-1),nn/np.linalg.norm(nn,axis=1,keepdims=True)
    dd=A(.40,0,-1); dd/=np.linalg.norm(dd); lamellar(s,sode,lambda t:np.tile(dd,(np.size(t),1)),6,6,'lacquer',{n:1},step=.047,h=.060,taper=.015)
    s.tube([a+A(.036+.022*math.cos(y*9),y,.078-.03*abs(y/.13)**2) for y in np.linspace(-.136,.136,12)],.0095,'edge',{n:1},8,us=3)
    s.tubes([([A(.105,y*.6,shz+.085),a+A(.02,y,.085)],.005) for y in(-.07,.07)],'cord',{'chest':.5,n:.5},5,us=6)
    # пояс, узел, бубенец, ножны
    for k in range(3): t=np.linspace(0,TAU,40); s.tube(np.stack([np.cos(t)*(.160+.003*(k==1)),.004+np.sin(t)*(.128+.003*(k==1)),wz+.004+.017*k+.004*np.sin(t*3+k)],-1),.0115,'cord' if k==1 else 'wrap','hips',8,us=4)
    s.tube([A(-.02+.02*math.cos(q),-.146-.010*math.sin(q*2),wz+.02+.018*math.sin(q)) for q in np.linspace(0,TAU,14)],.011,'cord','hips',8,us=4)
    for k,(dx,L) in enumerate(((-.03,.26),(.02,.20))): n=s.chain('obi%d'%k,'hips',[A(-.02+dx*.3,-.150,wz+.01),A(-.02+dx,-.200,wz-L*.5),A(-.02+dx*1.3,-.205,wz-L)],kind='cord'); s.tube([A(-.02+dx*q*1.2,-.150-.05*math.sin(min(1,q*1.6)*PI/2),wz+.01-L*q) for q in np.linspace(0,1,12)],lambda q:.0085+.005*(q>.86),'cord',lambda P,n=n,L=L:{'hips':1-ss(wz+.01,wz-.04,-P[:,2]+2*wz-.03),n[0]:1-ss(L*.4,L*.6,wz-P[:,2]),n[1]:ss(L*.4,L*.6,wz-P[:,2])},8,us=4)
    n=s.chain('bell','hips',[A(-.115,-.150,wz),A(-.118,-.195,wz-.13)],kind='cord')[0]; bc=A(-.118,-.195,wz-.125); s.tube([A(-.110,-.140,wz+.01),A(-.114,-.175,wz-.04),bc+A(0,0,.024)],.004,'cord',{n:1},6,us=5)
    s.add(grid(np.array([ring((0,0,0),.025*math.sin(q),.025*math.sin(q),20,z=.025*math.cos(q)) for q in np.linspace(.06,PI-.06,13)])[::-1]+bc,True,True),'gold',{n:1}); s.tube([bc+A(math.cos(q)*.0258,math.sin(q)*.0258,-.004) for q in np.linspace(0,TAU,20)],.0022,'edge',{n:1},5); s.tube([bc+A(q,-.002,-.0235+.4*q*q/.026) for q in(-.018,0,.018)],.0028,'dark',{n:1},5)
    saya0,saya1=A(.150,-.215,wz+.045),A(.235,.545,wz-.225); q=np.linspace(0,1,22); sa=saya0+(saya1-saya0)*q[:,None]+np.stack([0*q,0*q,.055*np.sin(q*PI)],-1); np0=len(s.parts)
    s.tube(sa,lambda q:.0195-.0035*q,'saya','hips',14,flat=.72,us=2)
    for i in(0,1,6,21): dl=sa[1]-sa[0]; s.tube([sa[i]-dl*.10,sa[i]+dl*.12],.0225,'gold','hips',14,flat=.76,us=3)
    s.tube([sa[5]+A(math.cos(q)*.030,.012*math.sin(q*2),math.sin(q)*.030) for q in np.linspace(0,TAU*2.5,40)],.0048,'cord','hips',6,us=6); sayac=merge(s.parts[np0:])
    # короткий клинок за поясом: рукоять торчит спереди
    w0,w1=A(.115,-.255,wz+.075),A(.165,.12,wz-.02); wk=np.stack([lerp(w0,w1,q) for q in np.linspace(0,1,9)]); s.tube(wk[3:],.0165,'saya','hips',12,flat=.7,us=2); s.tube(wk[:4],.0135,'tsuka','hips',10,flat=.75,us=4); s.tube([wk[3]-(wk[1]-wk[0])*.05,wk[3]+(wk[1]-wk[0])*.07],.028,'gold','hips',16,us=3)
    # голова
    hc=skull(s); mask(s,face_hero,hole_hero,res=(84,68) if fast else (112,92))
    # шляпа сидит на бровях
    Hc=A(0,-.004,hz+.128); R0=.352; tilt=.085
    def hat(r,t,o=0):
        r=np.asarray(r,float)*.95; q=r/(R0*.95); z=.158*(1-q**1.25)-.014*q**6+.0035*np.sin(t*36)*ss(.1,.4,q)+.008*vnz(np.cos(t)*2,np.sin(t)*2,q*2)*q+o; y=np.sin(t)*r; return Hc+np.stack([np.cos(t)*r,y*math.cos(tilt)-z*math.sin(tilt),y*math.sin(tilt)+z*math.cos(tilt)],-1)
    C=144; t=np.arange(C)/C*TAU; rad=[.012,.03,.06,.10,.14,.18,.22,.26,.30,.33,.352]; P=[]
    for i,r in enumerate(rad): rr=np.full(C,r) if r<.32 else r+(r-.32)/.032*(.012*vnz(t*3,1,1)+.010*vnz(t*19,2,2)-.050*((t>1.1)&(t<1.32))-.030*((t>4.0)&(t<4.12))); P.append(hat(rr+.004*(i%2),t,.004*(i%2)))
    s.add(grid(np.array(P),True,uv=np.stack(np.meshgrid(np.arange(C+1)/C*7,np.array(rad)*3.4),-1)),'straw','head',solid=.006,rnd=.5)
    th=np.linspace(0,TAU,60)
    for r,w_ in((.09,.004),(.18,.004),(.27,.004),(.322,.006)): s.tube(hat(np.full(60,r),th,.006),w_*.75,'strawdark','head',5,us=5); s.tube(hat(np.full(60,r),th,-.011),w_,'bamboo','head',5,us=5)
    s.tubes([(hat(np.array([.05,.15,.25,.33]),np.full(4,q),-.010),.0042) for q in np.arange(14)/14*TAU],'bamboo','head',5,flat=.8,us=5)
    it=[]
    for k in range(int(520*ds)): a=rng.random()*TAU; r=.300+.045*rng.random(); L=.015+.060*rng.random()**2.2; it.append((np.array([hat(r,np.array(a),.003),hat(r+L*.6,np.array(a+.04*rng.normal()),-.006*rng.random()),hat(r+L,np.array(a+.08*rng.normal()),-.03*rng.random())]),lambda q:.0019*(1-.7*q)))
    s.tubes(it,'straw','head',3); s.tube(np.array([hat(.012,np.array(0.),-.004),hat(.008,np.array(0.),.018)]),.017,'strawdark','head',10,us=5)
    for k in range(3): s.tube([A(math.cos(q)*(.096+.003*k),hc[1]+math.sin(q)*(.110+.003*k),hz+.150+.010*k) for q in np.linspace(0,TAU,30)],.0075,'wrap','head',7,us=5)
    for x in(1,-1):
        s.tube([A(x*.099,-.012,hz+.150),A(x*.096,-.045,hc[2]-.01),A(x*.080,-.076,hc[2]-.075),A(x*.040,-.106,hc[2]-.128),A(x*.004,-.114,hc[2]-.147)],.0044,'cord','head',7,us=5); s.tube([A(0,-.116,hc[2]-.147),A(x*.016,-.126,hc[2]-.170),A(x*.010,-.130,hc[2]-.215)],.0038,'cord','head',6,us=5)
    hair(s,hc,int(300*ds),(-.25,PI+.25),(.24,.50),front=(int(70*ds),(.78,1.08),(.16,.34)))
    # плащ: симуляция поверх тела и ножен
    outer=s.collider(extra=[sayac],fat=.16,skirt=[(wz-.30,.215,.180),(wz-.02,.190,.155),(wz+.02,.10,.08)]); R,C=int(56*ds),int(92*ds); tt=np.linspace(0,1,C); a=PI/2+(tt-.5)*math.radians(188); P=[]; L=np.array([1.04+.05*nz(q*5,1,1) for q in tt])
    for i in range(R):
        d=i/(R-1)*L; r=interp(d,[0,.08,.2,.5,1.15],[.115,.185,.250,.33,.46]); z=shz+.075-interp(d,[0,.08,.2,1.2],[0,.03,.13,1.10]); f=(.010+.030*ss(.05,.5,d))*np.sin(tt*TAU*8+.8*np.sin(d*4)); P.append(np.stack([np.cos(a)*(r*1.12+f),.022+np.sin(a)*(r*.86+f),z],-1))
    P=np.array(P); pin=np.zeros((R,C)); pin[0]=1; pin[1]=.8; Q=drape(P,pin,[outer],frames=30 if fast else 50,stiff=7,bend=.12,mass=.36,dist=.012,quality=5,wind=((-PI/2-.2,0,.25),60,1.0)); Q=smooth_grid(Q,1)
    v=np.linspace(0,1,R)[:,None]*np.ones((1,C)); u=np.ones((R,1))*tt[None]; n1=vnz(u*23,v*3,9); n2=vnz(u*9,v*8,21); cut=.88+.09*vnz(u*16,2,5)+.07*vnz(u*47,3,7)-.05*np.abs(2*u-1)**3; ho=((v>.60)&(n1>.40-.30*(v-.60)))|(n2>.58)|(v>cut)
    ch=sheet_chain(s,'cloak',Q,[.06,.28,.5,.72,.94],4,.12,kind='cloak'); s.add(grid(Q,holes=ho,us=2.2),'cloak',gw(Q,sheet_w(ch,R,C,[.06,.28,.5,.72,.94],.12)),solid=.004,smooth=75,flex=lambda q:.3*ss(shz-.3,.3,2*0+q[:,2]*-1+shz) if 0 else .3*(1-ss(.35,1.1,q[:,2]))); clk=[s.parts[-1]]
    # мино: соломенная накидка стекает по плечам, слева спереди доспех открыт
    outer=s.collider(parts=[p for p in s.parts if p.mat in('kimono','lacquer','cloak')]); st=[]; n=int(1500*ds)
    for k in range(n):
        while True:
            a=rng.uniform(-PI,PI); f=(a+PI/2+PI)%TAU-PI # f: угол от «вперёд», плюс — влево
            if not -.50<f<1.30: break
        lay=k%5; d0=.012+.040*lay+.02*rng.random(); d=A(math.cos(a),math.sin(a)*.8,-.25); st.append((A(math.cos(a)*(.080+d0),.010+math.sin(a)*(.075+d0*.8),shz+.10-.10*d0-.7*max(0,d0-.06)*.6),d,.020-.0035*lay+.006*rng.random()))
    mc=[s.chain('mino%d'%i,'chest',[s.at('upperarm.l')*A(0,1,1)+A(math.cos(q)*.17,math.sin(q)*.13,.03),A(math.cos(q)*.27,.01+math.sin(q)*.20,shz-.30)],kind='mino')[0] for i,q in enumerate((PI*.5,PI*1.02,0.05,-PI*.62))]; mq=(PI*.5,PI*1.02,.05,-PI*.62)
    def wm(P):
        a=np.arctan2(P[:,1]-.01,P[:,0]); D=ss(.06,.36,shz+.05-P[:,2]); W={'chest':1-.75*D}; ws=[np.maximum(0,1-np.abs((a-q+PI)%TAU-PI)/1.5)+1e-4 for q in mq]; t=sum(ws)
        for b,x in zip(mc,ws): W[b]=.75*D*x/t
        x=np.abs(P[:,0]); o=ss(.16,.27,x)*.42
        for k in W: W[k]=W[k]*(1-o)
        W['upperarm.l']=o*(P[:,0]>0); W['upperarm.r']=o*(P[:,0]<=0); return W
    strands(s,outer,st,lambda i:rng.uniform(.17,.30),'mino',wm,off=.010,seg=6,r=.0044,grav=.28,n=3,flex=lambda P:.12*ss(shz-.4,shz+.05,2*shz-.35-P[:,2]))
    for k in range(2): s.tube([A(math.cos(q)*(.108+.01*k),.012+math.sin(q)*(.098+.01*k),shz+.088-.012*k+.004*math.sin(q*22)) for q in np.linspace(0,TAU,50)],.008,'rope','chest',7,us=6)
    # шарф
    for k in range(4):
        P=[]
        for t_ in np.linspace(0,TAU,56):
            sn,cs=math.sin(t_),math.cos(t_); cr=.094+.016*(k%2)+.012*nz(cs*2,sn*2,k*4.); c=A(cs*cr*1.10,.010+sn*cr,hz-.092+.023*k+.018*math.sin(t_+k*1.7)-.026*abs(sn)*(sn<0)); d=A(cs,sn,0); b=np.arange(12)/12*TAU; rr=.021*(1+.34*np.array([nz(t_*3,math.cos(q)*1.3+k*5,math.sin(q)*1.3) for q in b])+.17*np.sin(b*3+t_*5)); P.append(c+d*(np.cos(b)*rr)[:,None]+A(0,0,1)*(np.sin(b)*rr*.9)[:,None])
        P[-1]=P[0]; s.add(grid(np.array(P),True,us=3),'scarf','chest')
    scarf_tail(s,'scarfa',(.055,.105,hz-.055),1.15,.115,0); scarf_tail(s,'scarfb',(.015,.110,hz-.065),.85,.090,1,n=5)
    s.finish(out,rays=14 if fast else 26); return s
if __name__=='__main__': hero(sys.argv[1],'fast' in sys.argv)
