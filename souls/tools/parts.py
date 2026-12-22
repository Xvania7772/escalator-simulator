"""Крупные части костюма: торс, штаны, кираса, наплечники, юбки, плащ, шляпы, маски. Общие для героя, врагов и боссов."""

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
def hair(s,hc,n,ang,L,chain=True,r=.0036,mat='hair',seg=9,out=(.010,.055),front=None,wave=.02,bones=3,start=(.03,.09),crown=False):
    """Волосы от черепа вниз; дальняя часть — на пружинах."""
    rng=s.rng; it=[]; Lm=0
    for k in range(n):
        a=rng.uniform(*ang); fr=False
        if front and k<front[0]: a=rng.choice([-1,1])*rng.uniform(*front[1])-PI/2; fr=True
        l=rng.uniform(*(front[2] if fr else L)); Lm=max(Lm,l); b=hc+A(math.cos(a)*.080,math.sin(a)*.094,rng.uniform(*start)); ph=rng.random()*2+3*round(a*3); q=np.linspace(0,1,seg); o=out[0]+out[1]*ss(.2,.7,q)*(0.55 if fr else 1)
        it.append((np.stack([b[0]+math.cos(a)*o+wave*np.sin(q*4+ph)*q,b[1]+math.sin(a)*o+wave*np.cos(q*3+ph)*q,b[2]-l*q],-1) if not crown else np.concatenate([[hc+A(math.cos(a)*.085*math.sin(e)*jr,.006+math.sin(a)*.100*math.sin(e)*jr,.130*math.cos(e)*jr) for jr in [1+.05*rng.random()] for e in(.10,.42,.78,1.08)],np.stack([b[0]+math.cos(a)*o+wave*np.sin(q*4+ph)*q,b[1]+math.sin(a)*o+wave*np.cos(q*3+ph)*q,b[2]-l*q],-1)]),lambda x:r*(1-.88*x)))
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
def haircap(s,hc,mat='hair',front=.90,sd=1.50,bk=2.0,k=1.,strand=.0035,rx=.088,ry=.108,rz=.128,part=0.):
    """Плотная основа причёски: линия волос спереди, пряди рельефом."""
    C=96; t=np.arange(C)/C*TAU; f=-np.sin(t); am=np.where(f>0,sd+(front-sd)*f**.8,sd+(bk-sd)*(-f)**.8)+.05*np.sin(t*23)*(.4+.6*np.sin(t*7)**2); P=[]
    for q in np.linspace(.02,1,15): a=am*q; r=1+(strand/.1)*np.sin(t*37+2*np.sin(q*4))*q-(.05*part*np.exp(-(np.cos(t)/.10)**2)*(f>0)); P.append(hc+np.stack([np.cos(t)*rx*np.sin(np.minimum(a,1.57))*r,.004+np.sin(t)*ry*np.sin(np.minimum(a,1.57))*r-.012*np.maximum(0,f)*np.sin(a),rz*np.cos(a)*r],-1)*k+0)
    s.add(grid(np.array(P),True,us=6),mat,'head',smooth=80)
def scarf_tail(s,name,base,L,w0,k,n=7,mat='scarf',direc=(.35,.80),parent='chest',drop=.34):
    P=[]; R,C=44,13
    for i in range(R):
        q=i/(R-1); c=np.array(base)+A(direc[0]*L*q**1.1,direc[1]*L*q-.05*math.sin(q*4+k),-drop*L*q**1.2+.035*math.sin(q*9+k*2)*q); w_=w0*(1+.10*q)*float(ss(-.10,.08,q)); tw=.55+.8*math.sin(q*3.0+k); e=np.linspace(-.5,.5,C); rag=0 if q<.88 else (q-.88)*8*np.array([.10*nz(j*.8,k*3,2)+.05*nz(j*2.3,k,7) for j in range(C)])
        fold=.016*np.sin(e*14+q*7)*(.35+q)+.010*np.sin(e*27+q*3+k); P.append(c+np.stack([e*w_*.25*math.sin(tw)+rag*.6+fold*.3,e*w_*math.sin(tw)*.5+rag+fold,e*w_*math.cos(tw)],-1))
    P=np.array(P); ch=sheet_chain(s,name,P,[.5],n,.02,parent,kind='scarf'); s.add(grid(P,us=3),mat,gw(P,sheet_w(ch,R,C,[.5],.02,parent)),solid=.003,flex=lambda q:.35*np.clip(np.linalg.norm(q-np.array(base),axis=1)/L,0,1)); return P

def zz(s): N=s.N; return N['hips'].z,N['chest'].z,N['upperarm.l'].z,N['head'].z,N['lowerleg.l'].z
def folds(t,q,seed,amp=1.): # тяжёлые складки: крупные и мелкие, с заломами
    return amp*(.013*np.sin(t*7+1.7*math.sin(q*2.6+seed)+seed)+.008*np.sin(t*13+2.5*q+seed*3)+.012*vnz(np.cos(t)*2.2+seed,np.sin(t)*2.2,q*3.)+.006*vnz(np.cos(t)*6,np.sin(t)*6+seed,q*9.))
def hakama(s,mat='hakama',r=.142,zb=None,cinch=.062,mid=None,cord='cord',res=(40,56),puff=.05,top=.10):
    """Штаны, собранные под коленом: ткань провисает над перевязью."""
    hp,cz,shz,hz,kz=zz(s); zb=kz-.045 if zb is None else zb; zt=hp+.075
    for k in 'lr':
        x=1 if k=='l' else -1; h=s.N['upperleg.'+k]; K=s.N['lowerleg.'+k]; R,C=res; t=np.arange(C)/C*TAU; P=[]
        for i in range(R):
            q=i/(R-1); u=min(1,q/.86); z=lerp(zt,zb-puff,u) if q<.86 else zb-puff+puff*1.05*math.sin((q-.86)/.14*PI/2); rr=interp(q,[0,.12,.32,.62,.80,.90,.96,1],[top,.106,lerp(.108,r,.25),r,r*1.0,r*.76,cinch*1.12,cinch]); cx=lerp(h.x,K.x,u); cy=lerp(h.y-.004,K.y+.012,u); f=folds(t,q*1.7,x*2.+3,min(1,q*5)*(1 if q<.9 else .35)); sag=.030*math.sin(PI*min(1,q*1.05))*np.maximum(0,-np.sin(t)); lift=.018*np.sin(t*3+x)*math.sin(PI*u)
            P.append(np.stack([cx+x*.008+np.cos(t)*(rr+f),cy+np.sin(t)*(rr*1.06+f)-sag*.4,np.full(C,z)+lift],-1))
        s.add(grid(np.array(P),True,us=2.2),mat,legw(s,k),smooth=70)
        if cord: s.tube(A(K.x,K.y+.012,zb+.006)+np.stack([np.cos(t)*(cinch+.004),np.sin(t)*(cinch+.007),.003*np.sin(t*3)],-1)[list(range(C))+[0]],.0065,cord,'lowerleg.'+k,6,us=5)
def torso(s,mat='kimono',b=1.,bare=False):
    hp,cz,shz,hz,kz=zz(s); prof=[(hp-.07,.135,.110),(hp+.05,.142,.112),(hp+.15,.138,.106),(cz-.03,.152,.112),(cz+.05,.166,.114),(shz-.01,.158,.100),(shz+.045,.112,.080),(shz+.085,.066,.063)]; z=np.linspace(hp-.07,shz+.085,22); g=lambda a,j:interp(a,[p[0] for p in prof],[p[j] for p in prof])*(b if j==1 else (b+1)/2); P=np.array([ring((0,.004,0),g(a,1),g(a,2),40,z=a,p=.94) for a in z])
    if bare: # мышцы и рёбра
        for i,a in enumerate(z): t=np.arange(40)/40*TAU; f=np.maximum(0,-np.sin(t)); P[i]+=np.stack([0*t,-f*(.010*gs(a-cz-.035,.045)*np.abs(np.cos(t))**.5*2-.006*math.sin(a*70)*gs(a-cz+.09,.07)*f),0*t],-1)
    s.add(grid(P,True,us=2.5),mat,tw(s))
def collar(s,mat='collar',b=1.,w=.034):
    hp,cz,shz,hz,kz=zz(s)
    for x,o in((1,.0),(-1,.007)):
        P=[]
        for q in np.linspace(0,1,18): a=A(np.interp(q,[0,.2,.5,1],[x*.064,x*.058,x*.026,-x*.05]),np.interp(q,[0,.18,.4,1],[.02,-.052,-.098,-.126*b])-o,lerp(shz+.092,shz-.12,q)); d=A(x*w,.004+.006*q,.010); P.append([a-d*.5,a-d*.25-A(0,.006,0),a+d*.2-A(0,.007,0),a+d*.5])
        s.add(grid(np.array(P),us=3),mat,tw(s),solid=.006)
def lapels(s,mat='collar',b=1.,w=.040,zb=None,wide=.075,lift=.006,x0=.060):
    """Запах кимоно: две полы воротника от шеи до пояса, лежащие на теле."""
    hp,cz,shz,hz,kz=zz(s); zb=hp+.17 if zb is None else zb; prof=[(hp-.07,.135,.110),(hp+.05,.142,.112),(hp+.15,.138,.106),(cz-.03,.152,.112),(cz+.05,.166,.114),(shz-.01,.158,.100),(shz+.045,.112,.080),(shz+.085,.066,.063)]
    def Y(x,z,o): rx=interp(z,[p[0] for p in prof],[p[1] for p in prof])*b; ry=interp(z,[p[0] for p in prof],[p[2] for p in prof])*(b+1)/2; return .004-ry*math.sqrt(max(.02,1-(x/rx)**2))-o
    for x,o in((-1,lift),(1,lift+.007)):
        P=[]
        for q in np.linspace(0,1,22):
            if q<.22: u=q/.22; c=A(x*lerp(x0*.92,x0,u),lerp(.052,-.046,u)*b,lerp(shz+.098,shz+.070,u)); d=A(x*w*.42,0,-w*.55)
            else: u=(q-.22)/.78; z=lerp(shz+.070,zb,u); X=x*x0*(1-u)-x*wide*u; c=A(X,min(-.046,Y(X,z,o)) if u<.2 else Y(X,z,o),z); d=A(x*w*(.62+.20*u),0,-w*.32)
            row=[]
            for e in(-.5,-.2,.2,.5): v=c+d*e; v[1]=v[1] if q<.30 else Y(v[0],v[2],o+.004*(abs(e)<.4)); row.append(v)
            P.append(row)
        s.add(grid(np.array(P)[:,::(1 if x>0 else -1)],us=3),mat,tw(s),solid=.006,fix=True)
def sleeve(s,k,mat='kimono',L=1.,r0=.074,r1=.100,rag=1.,res=(30,40),droop=0.,seed=0,chain=False):
    """Рукав от плеча. L: 1 — чуть ниже локтя. droop: свисающее полотнище (фурисодэ)."""
    x=1 if k=='l' else -1; a,b,c=[s.at(n+k) for n in('upperarm.','lowerarm.','wrist.')]; R,C=res; d=(b-a)/np.linalg.norm(b-a); e=(c-b)/np.linalg.norm(c-b); path=[a-d*.03+A(-x*.02,0,.012),a+d*.05,lerp(a,b,.5),b,b+e*.07*L,b+e*(.07+.17*max(0,L-1))] if L<=1 else [a-d*.03+A(-x*.02,0,.012),a+d*.05,lerp(a,b,.5),b,lerp(b,c,.45*(L-.4)),lerp(b,c,min(.98,L*.52))]
    l=np.linspace(0,1,R); s_=np.cumsum([0]+[np.linalg.norm(path[i+1]-path[i])+1e-6 for i in range(len(path)-1)]); s_/=s_[-1]; cen=np.stack([np.interp(l,s_,[p[i] for p in path]) for i in range(3)],-1); rr=interp(l,[0,.2,.6,.85,1],[r0,r0*1.05,lerp(r0,r1,.4),lerp(r0,r1,.75),r1]); th=np.arange(C)/C*TAU; P=[]
    for i in range(R):
        q=l[i]; f=folds(th,q*2.2,seed+x,.75*min(1,q*4)); dn=np.maximum(0,-np.sin(th)); rg=(np.array([.020*nz(j*.7,x,3+seed)+.028*nz(j*.23,x,8+seed) for j in range(C)]))*rag*float(ss(.8,1,q)); ax=d if q<.55 else e; u=A(0,1,0)-ax*ax[1]; u/=np.linalg.norm(u); w=np.cross(u,ax); w=w if w[2]>0 else -w; P.append(cen[i]+np.outer(np.cos(th),u)*(rr[i]+f)[:,None]+np.outer(np.sin(th),w)*(rr[i]+f+.012*q*dn)[:,None]+np.outer(rg,ax)-np.outer(dn**1.5*droop*float(ss(.35,.95,q)),A(0,0,1)))
    P=np.array(P); c0=P[0].mean(0); P=np.concatenate([[c0+(P[0]-c0)*.45+A(-x*.075,0,-.030),c0+(P[0]-c0)*.86+A(-x*.034,0,-.004)],P]); W=armpose(s,k) # край уходит внутрь плеча
    if droop and chain:
        g=P[-3:].mean((0,1)); n=s.chain('slv'+k,'lowerarm.'+k,[g+A(0,0,-.03),g+A(0,0,-droop*.55),g+A(0,0,-droop*1.05)],kind='sleeve'); base=W
        def W(Q): o=base(Q); m=ss(.05,.18,g[2]-Q[:,2]); m2=ss(droop*.45,droop*.7,g[2]-Q[:,2]); o={a_:v*(1-m) for a_,v in o.items()}; o[n[0]]=m*(1-m2); o[n[1]]=m*m2; return o
    s.add(grid(P,True,us=2.5),mat,W,solid=.004,smooth=70); return P
def cuirass(s,mat='lacquer',rx=(.200,.202,.178,.160),ry=(.140,.142,.124,.114),rows=6,nl=22,cord='cord',edge='edge',every=2,cy=.045,plate=True,straps=True,button='gold',step_k=1.28,low=.075):
    hp,chz,shz,hz,kz=zz(s); m=rows-1; rxb=lambda r:np.interp(r,[0,m*.17,m*.5,m],rx); ryb=lambda r:np.interp(r,[0,m*.17,m*.5,m],ry); cz=chz+cy
    def path(t,r): a=t*TAU+PI/2; ca,sa=np.cos(a),np.sin(a); bw=.014*math.sin(min(1,r/(m*.6))*PI)*np.maximum(0,-sa); e=np.stack([rxb(r)*np.sign(ca)*np.abs(ca)**.9,.004+(ryb(r)+bw)*np.sign(sa)*np.abs(sa)**.9,np.full_like(ca,cz)],-1); n=np.stack([ca*.75,sa,np.zeros_like(ca)],-1); return e,n/np.linalg.norm(n,axis=1,keepdims=True)
    stp=(cz-(hp+low))/rows; lamellar(s,path,lambda t:np.tile(A(0,0,-1),(np.size(t),1)),rows,nl,mat,lambda P:{'spine':1-ss(chz-.05,chz+.03,P[:,2]),'chest':ss(chz-.05,chz+.03,P[:,2])},step=stp,h=stp*step_k,cord=cord,edge=edge,every=every)
    X=np.linspace(-1,1,21); kx=rx[0]/.182; ky=ry[0]/.134
    if plate:
        for f in(1,-1):
            P=[]
            for z,k,dp in((cz+.105,.100,.108),(cz+.085,.114,.117),(cz+.04,.134,.131),(cz+.0,.152,.139),(cz-.022,.157,.139)): P.append(np.stack([X*k*kx*f,-f*(np.sqrt(np.maximum(0,1-(X*k/.20)**2))*dp*ky+.004)+.004,np.full(21,z)-.014*X**2*(z>cz+.09)],-1))
            s.add(grid(np.array(P)[::-1],us=2.2),mat,'chest',solid=.006,bevel=.0016,smooth=40); s.tubes([(np.array(P)[0]+A(0,-f*.004,0),.0040)],edge,'chest',6,flat=1,us=3)
    if straps:
        for x in(1,-1):
            P=[]
            for q in np.linspace(0,1,14): a=PI*q; c=A(x*(.104*kx+.012*math.sin(a)),-math.cos(a)*.112*ky+.004,cz+.075+.085*math.sin(a)**.8); P.append([c+A(dx,0,-abs(dx)*.12) for dx in(-.026,-.013,0,.013,.026)])
            s.add(grid(np.array(P)[:,::(-1 if x>0 else 1)],us=2),mat,'chest',solid=.006,bevel=.0015,fix=True); s.tube([A(x*.104*kx,-.118*ky,cz+.070),A(x*.104*kx,-.128*ky,cz+.070)],.010,button,'chest',10)
def tassets(s,panels,mat='lacquer',rows=4,step=.058,h=.071,rx=.168,ry=.134,fl=.013,cord='cord',edge='edge',nl=5,every=1,taper=.05,wz=None):
    hp=s.N['hips'].z; wz=hp+.075 if wz is None else wz
    for i,(a0,w_) in enumerate(panels):
        L=step*rows; n=s.chain('ks%d'%i,'hips',[A(math.cos(a0)*rx,math.sin(a0)*ry,wz),A(math.cos(a0)*(rx+fl*rows),math.sin(a0)*(ry+fl*1.1*rows),wz-L-.02)],kind='plate')[0]
        def sk(t,r,a0=a0,w_=w_): a=a0+(t-.5)*w_; return np.stack([np.cos(a)*(rx+fl*r),np.sin(a)*(ry+fl*1.1*r),np.full_like(a,wz-.012)],-1),np.stack([np.cos(a),np.sin(a),0*a],-1)
        lamellar(s,sk,lambda t:np.tile(A(0,0,-1),(np.size(t),1)),rows,nl,mat,{n:1},step=step,h=h,taper=taper,cord=cord,edge=edge,every=every)
        if cord: s.tubes([([A(math.cos(a)*(rx+.003),math.sin(a)*(ry+.003),wz+.014),A(math.cos(a)*(rx+.014),math.sin(a)*(ry+.014),wz-.03)],.0045) for a in(a0-.16,a0+.16)],cord,{'hips':.5,n:.5},5,us=6)
P7=((-PI/2-.37,.60),(-PI/2+.37,.60),(-.46,.62),(PI+.46,.62),(.42,.62),(PI-.42,.62),(PI/2,.70))
def sode(s,k,mat='lacquer',rows=6,w=.290,step=.048,h=.061,nl=6,cord='cord',edge='edge',out=.045,every=1,tilt=.42,taper=.018):
    x=1 if k=='l' else -1; a=s.at('upperarm.'+k); n=s.chain('sode_'+k,'upperarm.'+k,[a+A(x*.035,0,.080),a+A(x*(.03+tilt*rows*step),0,.08-rows*step)],kind='plate')[0]
    def path(t,r): y=(t-.5)*w; b=(t-.5)*1.7; nn=np.stack([np.full_like(b,1.*x),np.sin(b)*.65,np.full_like(b,.42)],-1); return np.stack([a[0]+x*(out+.026*np.cos(b*1.6)),.004+y*(1 if x>0 else -1),a[2]+.074-.03*np.abs(2*t-1)**2],-1),nn/np.linalg.norm(nn,axis=1,keepdims=True)*np.array([1,1 if x>0 else -1,1])
    dd=A(x*tilt,0,-1); dd/=np.linalg.norm(dd); lamellar(s,path,lambda t:np.tile(dd,(np.size(t),1)),rows,nl,mat,{n:1},step=step,h=h,taper=taper,cord=cord,edge=edge,every=every)
    s.tube([a+A(x*(out-.004+.026*math.cos(y*9)),y,.082-.03*abs(y/(w/2))**2) for y in np.linspace(-w*.51,w*.51,12)],.010,edge or mat,{n:1},8,us=3)
    if cord: s.tubes([([A(x*.105,y*.6,s.N['upperarm.l'].z+.085),a+A(x*.02,y,.088)],.005) for y in(-.07,.07)],cord,{'chest':.5,n:.5},5,us=6)
def belt(s,mats=('wrap','cord','wrap'),rx=.162,ry=.130,r=.0115,knot='cord',tails=((-.03,.26),(.02,.20))):
    wz=s.N['hips'].z+.075
    for k,m in enumerate(mats): t=np.linspace(0,TAU,40); s.tube(np.stack([np.cos(t)*(rx+.003*(k%2)),.004+np.sin(t)*(ry+.003*(k%2)),wz+.004+r*1.5*k+.004*np.sin(t*3+k)],-1),r,m,'hips',8,us=4)
    if knot:
        s.tube([A(-.02+.02*math.cos(q),-ry-.018-.010*math.sin(q*2),wz+.02+.018*math.sin(q)) for q in np.linspace(0,TAU,14)],.011,knot,'hips',8,us=4)
        for k,(dx,L) in enumerate(tails): n=s.chain('obi%d'%k,'hips',[A(-.02+dx*.3,-ry-.022,wz+.01),A(-.02+dx,-ry-.075,wz-L*.5),A(-.02+dx*1.3,-ry-.080,wz-L)],kind='cord'); s.tube([A(-.02+dx*q*1.2,-ry-.022-.05*math.sin(min(1,q*1.6)*PI/2),wz+.01-L*q) for q in np.linspace(0,1,12)],lambda q:.0085+.005*(q>.86),knot,lambda P,n=n,L=L:{'hips':1-ss(wz+.01,wz-.04,-P[:,2]+2*wz-.03),n[0]:1-ss(L*.4,L*.6,wz-P[:,2]),n[1]:ss(L*.4,L*.6,wz-P[:,2])},8,us=4)
def cutcols(P,cut): # рваный край без ступенек: каждый столбец кончается на своей длине
    R,C,_=P.shape; f=np.linspace(0,1,R)[:,None]*cut[None]*(R-1); i=np.minimum(f.astype(int),R-2); u=(f-i)[...,None]; j=np.arange(C)[None].repeat(R,0); return P[i,j]*(1-u)+P[i+1,j]*u
def rags(n1,n2,u,v,seed=0): return ((v>.55)&(v<.97)&(vnz(u*31,v*2.2,9+seed)>n1-.25*(v-.60)))|((v<.97)&(vnz(u*9,v*8,21+seed)>n2))
def hemcut(u,hem,seed=0,k=1.,per=False): x=(lambda f,z:vnz(np.cos(u*TAU)*f/6.3,np.sin(u*TAU)*f/6.3,z+seed)) if per else (lambda f,z:vnz(u*f,2.,z+seed)); return np.clip(hem+k*(.10*x(16,5)+.10*x(47,7)+.05*x(90,3)),.3,1)
def cloak(s,outer,mat='cloak',L=1.04,arc=188,holes=(.40,.58,.88),res=(56,92),r=(.115,.185,.250,.33,.46),frames=50,seed=0,wind=60,tc=(.06,.28,.5,.72,.94),n=4,name='cloak',ztop=.075,stiff=7):
    shz=s.N['upperarm.l'].z; R,C=res; tt=np.linspace(0,1,C); a=PI/2+(tt-.5)*math.radians(arc); P=[]; LL=np.array([L+.05*nz(q*5,1,1+seed) for q in tt])
    for i in range(R):
        d=i/(R-1)*LL; rr=interp(d,[0,.08,.2,.5,1.15],r); z=shz+ztop-interp(d,[0,.08,.2,1.2],[0,.03,.13,1.13]); k=ss(.04,.45,d); f=k*(.022*np.sin(tt*TAU*6.5+.7*np.sin(d*3)+seed)+.013*np.sin(tt*TAU*14+2*d+seed*2)+.030*vnz(tt*7,d*1.5,seed+1.)+.010*vnz(tt*24,d*5,seed+4.)); P.append(np.stack([np.cos(a)*(rr*1.10+f),.022+np.sin(a)*(rr*.84+f),z+.02*k*np.sin(tt*TAU*6.5+1)],-1))
    Q=np.array(P)
    v=np.linspace(0,1,R)[:,None]*np.ones((1,C)); u=np.ones((R,1))*tt[None]; ch=sheet_chain(s,name,Q,list(tc),n,.12,kind='cloak'); w=gw(Q,sheet_w(ch,R,C,list(tc),.12)); Q=cutcols(Q,hemcut(tt,holes[2]-.05*np.abs(2*tt-1)**3,seed)) if holes else Q; return s.add(grid(Q,holes=rags(*holes[:2],u,v,seed) if holes else None,us=2.2),mat,w,solid=.004,smooth=75,flex=lambda q:.3*(1-ss(.35,1.1,q[:,2])))
def mino(s,outer,n=900,skip=(-.50,1.30),L=(.17,.30),mat='mino',r=.0052,seg=6,rope='rope'):
    shz=s.N['upperarm.l'].z; rng=s.rng; st=[]
    for k in range(n):
        while True:
            a=rng.uniform(-PI,PI); f=(a+PI/2+PI)%TAU-PI
            if not skip[0]<f<skip[1]: break
        lay=k%5; d0=.012+.040*lay+.02*rng.random(); d=A(math.cos(a),math.sin(a)*.8,-.25); st.append((A(math.cos(a)*(.080+d0),.010+math.sin(a)*(.075+d0*.8),shz+.10-.10*d0-.7*max(0,d0-.06)*.6),d,.020-.0035*lay+.006*rng.random()))
    mq=(PI*.5,PI*1.02,.05,-PI*.62); mc=[s.chain('mino%d'%i,'chest',[s.at('upperarm.l')*A(0,1,1)+A(math.cos(q)*.17,math.sin(q)*.13,.03),A(math.cos(q)*.27,.01+math.sin(q)*.20,shz-.30)],kind='mino')[0] for i,q in enumerate(mq)]
    def wm(P):
        a=np.arctan2(P[:,1]-.01,P[:,0]); D=ss(.06,.36,shz+.05-P[:,2]); W={'chest':1-.75*D}; ws=[np.maximum(0,1-np.abs((a-q+PI)%TAU-PI)/1.5)+1e-4 for q in mq]; t=sum(ws)
        for b,x in zip(mc,ws): W[b]=.75*D*x/t
        x=np.abs(P[:,0]); o=ss(.17,.28,x)*.40
        for k in W: W[k]=W[k]*(1-o)
        W['upperarm.l']=o*(P[:,0]>0); W['upperarm.r']=o*(P[:,0]<=0); return W
    strands(s,outer,st,lambda i:rng.uniform(*L),mat,wm,off=.010,seg=seg,r=r,grav=.28,n=3,flex=lambda P:.12*ss(shz-.4,shz+.05,2*shz-.35-P[:,2]))
    if rope:
        for k in range(2): s.tube([A(math.cos(q)*(.108+.01*k),.012+math.sin(q)*(.098+.01*k),shz+.088-.012*k+.004*math.sin(q*22)) for q in np.linspace(0,TAU,50)],.008,rope,'chest',7,us=6)
def neckscarf(s,mat='scarf',n=4,r=.021,seed=0):
    hz=s.N['head'].z
    for k in range(n):
        P=[]
        for t_ in np.linspace(0,TAU,48):
            sn,cs=math.sin(t_),math.cos(t_); cr=.094+.016*(k%2)+.012*nz(cs*2,sn*2,k*4.+seed); c=A(cs*cr*1.10,.010+sn*cr,hz-.092+.023*k+.018*math.sin(t_+k*1.7)-.026*abs(sn)*(sn<0)); d=A(cs,sn,0); b=np.arange(12)/12*TAU; rr=r*(1+.34*np.array([nz(t_*3,math.cos(q)*1.3+k*5,math.sin(q)*1.3) for q in b])+.17*np.sin(b*3+t_*5)); P.append(c+d*(np.cos(b)*rr)[:,None]+A(0,0,1)*(np.sin(b)*rr*.9)[:,None])
        P[-1]=P[0]; s.add(grid(np.array(P),True,us=3),mat,'chest')
def robe(s,mat,zh,r1,r0=.150,open_=0,train=0.,res=(40,84),rag=0.,seed=0,name='robe',n=4,nc=8,legs=.55,kind='train',amp=1.,ztop=.10,back=0.):
    """Длинный подол: пружинные цепочки по кругу, верх у пояса; train — шлейф назад."""
    hp=s.N['hips'].z; zt=hp+ztop; R,C=res; t=np.arange(C)/C*TAU; P=[]; H=zt-zh
    for i in range(R):
        q=i/(R-1); bk=np.maximum(0,np.sin(t)); r=interp(q,[0,.10,.35,1],[r0,r0*1.07,lerp(r0,r1,.38),r1]); f=folds(t,q*1.5,seed,amp*(.3+1.7*q)); d=q*H; tr=train*bk**1.6*float(ss(.45,1,q)); z=np.maximum(zt-d,.012+.006*np.abs(np.sin(t*9))+0*t); P.append(np.stack([np.cos(t)*(r+f)*(1+.25*tr),.004+np.sin(t)*(r*.86+f)+tr+back*q*q,z+.0*t],-1))
    P=np.array(P); an=[c/nc*TAU+TAU/nc/2 for c in range(nc)]; ch=[]
    for c,a in enumerate(an): j=int(round(a/TAU*C))%C; vs=[.12+.88*i/n for i in range(n+1)]; ch.append(s.chain('%s%d'%(name,c),'hips',[P[int(round(v*(R-1))),j] for v in vs],kind=kind))
    v=np.linspace(0,1,R)[:,None]*np.ones((1,C)); W={'hips':1-ss(.05,.20,v)}; m=1-W['hips']; sq=np.clip((v-.12)/.88,0,1)*n
    for c,a in enumerate(an):
        dd=np.abs((t-a+PI)%TAU-PI)/(TAU/nc); wc=np.maximum(0,1-dd)[None]
        for i,b in enumerate(ch[c]): u=ss(i-.35,i+.35,sq) if i else 1.; d=1-ss(i+.65,i+1.35,sq) if i<n-1 else 1.; W[b]=wc*u*d*m
    if legs: # часть веса ногам, чтобы колени толкали ткань
        fr=np.clip(-np.sin(t)*1.2+.25,0,1)[None]*legs*m*(1-ss(.55,1.,v)*.5); L=ss(-.25,.25,np.cos(t))[None]
        for b in W: W[b]=W[b]*(1-fr)
        W['upperleg.l']=fr*L*(1-ss(.5,.7,v)); W['upperleg.r']=fr*(1-L)*(1-ss(.5,.7,v)); W['lowerleg.l']=fr*L*ss(.5,.7,v); W['lowerleg.r']=fr*(1-L)*ss(.5,.7,v)
    w=gw(P,W)
    if rag: P=cutcols(P,hemcut(t/TAU,.98-.22*rag,seed,rag*1.3,True))
    p=s.add(grid(P,True,us=2.2),mat,w,solid=.004,smooth=75,flex=lambda q:.2*(1-ss(.1,.6,q[:,2]))); return P
def kasa(s,mat='straw',R0=.352,tilt=.085,H=.158,zo=.128,ds=1.,frays=420,ribs=14):
    hz=s.N['head'].z; Hc=A(0,-.004,hz+zo); hc=A(0,.004,hz+.105); rng=s.rng
    def hat(r,t,o=0):
        r=np.asarray(r,float)*.95; q=r/(R0*.95); z=H*(1-q**1.25)-.014*q**6+.0035*np.sin(t*36)*ss(.1,.4,q)+.008*vnz(np.cos(t)*2,np.sin(t)*2,q*2)*q+o; y=np.sin(t)*r; return Hc+np.stack([np.cos(t)*r,y*math.cos(tilt)-z*math.sin(tilt),y*math.sin(tilt)+z*math.cos(tilt)],-1)
    C=120; t=np.arange(C)/C*TAU; rad=np.array([.012,.03,.06,.10,.14,.18,.22,.26,.30,.33,.352])*R0/.352; P=[]
    for i,r in enumerate(rad): rr=np.full(C,r) if r<.32*R0/.352 else r+(r-.32)/.032*(.012*vnz(t*3,1,1)+.010*vnz(t*19,2,2)-.050*((t>1.1)&(t<1.32))-.030*((t>4.0)&(t<4.12))); P.append(hat(rr+.004*(i%2),t,.004*(i%2)))
    s.add(grid(np.array(P),True,uv=np.stack(np.meshgrid(np.arange(C+1)/C*7,rad*3.4),-1)),mat,'head',solid=.006,rnd=.5); th=np.linspace(0,TAU,50)
    for r,w_ in((.09,.004),(.18,.004),(.27,.004),(.322,.006)): s.tube(hat(np.full(50,r),th,.006),w_*.75,'strawdark','head',5,us=5); s.tube(hat(np.full(50,r),th,-.011),w_,'bamboo','head',5,us=5)
    s.tubes([(hat(np.array([.05,.15,.25,.33]),np.full(4,q),-.010),.0042) for q in np.arange(ribs)/ribs*TAU],'bamboo','head',5,flat=.8,us=5); it=[]
    for k in range(int(frays)): a=rng.random()*TAU; r=.300+.045*rng.random(); L=.015+.060*rng.random()**2.2; it.append((np.array([hat(r,np.array(a),.003),hat(r+L*.6,np.array(a+.04*rng.normal()),-.006*rng.random()),hat(r+L,np.array(a+.08*rng.normal()),-.03*rng.random())]),lambda q:.0021*(1-.7*q)))
    s.tubes(it,mat,'head',3); s.tube(np.array([hat(.012,np.array(0.),-.004),hat(.008,np.array(0.),.018)]),.017,'strawdark','head',10,us=5)
    for k in range(3): s.tube([A(math.cos(q)*(.096+.003*k),hc[1]+math.sin(q)*(.110+.003*k),hz+.150+.010*k) for q in np.linspace(0,TAU,30)],.0075,'wrap','head',7,us=5)
    chinstrap(s)
def chinstrap(s,mat='cord'):
    hz=s.N['head'].z; hc=A(0,.004,hz+.105)
    for x in(1,-1): s.tube([A(x*.099,-.012,hz+.150),A(x*.096,-.045,hc[2]-.01),A(x*.080,-.076,hc[2]-.075),A(x*.040,-.106,hc[2]-.128),A(x*.004,-.114,hc[2]-.147)],.0044,mat,'head',7,us=5); s.tube([A(0,-.116,hc[2]-.147),A(x*.016,-.126,hc[2]-.170),A(x*.010,-.130,hc[2]-.215)],.0038,mat,'head',6,us=5)
def jingasa(s,mat='iron',R=.235,H=.115,zo=.150,crest=True):
    hz=s.N['head'].z; Hc=A(0,.004,hz+zo); C=40; t=np.arange(C)/C*TAU; P=[]
    for r in(.004,.03,.07,.12,.17,.21,R-.006,R): q=r/R; z=H*(1-q**1.15)+.004*np.cos(t*8)*q; d=.006*vnz(np.cos(t)*3,np.sin(t)*3,q*4); y=np.sin(t)*r; P.append(Hc+np.stack([np.cos(t)*r,y-z*.06,z+d+y*.06],-1))
    s.add(grid(np.array(P),True,us=2),mat,'head',solid=.005,smooth=30); s.tube([Hc+A(math.cos(q)*R,math.sin(q)*R-.0,.004+math.sin(q)*R*.06) for q in np.linspace(0,TAU,44)],.0055,'edge','head',6,us=3); s.tube([Hc+A(0,-.007,H-.004),Hc+A(0,-.007,H+.014)],.012,'edge','head',10)
    if crest: s.add(grid(np.array([ring((0,0,0),rr,rr,18,z=z) for z,rr in((0,.034),(.003,.032))])@np.array([[1,0,0],[0,0,1],[0,-1,0]])@np.array([[1,0,0],[0,.55,.83],[0,-.83,.55]])+Hc+A(0,-.158,.052),True,True),'gold','head')
    chinstrap(s)
def kabuto(s,mat='lacquer',sc=1.,horns='side',rows=4,cord='cord',edge='edge',gold='gold',ribs=16,neck=1.):
    """Шлем: рёбра, козырёк, ряды назатыльника, отвороты, рога."""
    hz=s.N['head'].z; hc=A(0,.010,hz+.118); C=ribs*4; t=np.arange(C)/C*TAU; P=[]
    for a in np.linspace(.06,1.50,11): r=math.sin(a); rr=(.0035*np.abs(np.cos(t*ribs/2))**6); P.append(hc+np.stack([np.cos(t)*(.108*r+rr)*sc,np.sin(t)*(.126*r+rr)*sc,np.full(C,.118*math.cos(a)*sc+.012)],-1))
    s.add(grid(np.array(P),True,us=2.5),mat,'head',solid=.005,smooth=30); zb=hc[2]+.118*math.cos(1.5)*sc+.012; s.tube([hc+A(math.cos(q)*.112*sc,math.sin(q)*.130*sc,zb-hc[2]) for q in np.linspace(0,TAU,40)],.006*sc,edge,'head',6,us=3)
    P=[] # козырёк
    for q in np.linspace(0,1,5): a=np.linspace(-PI/2-1.05,-PI/2+1.05,17); P.append(hc+np.stack([np.cos(a)*(.112+.045*q)*sc,np.sin(a)*(.130+.050*q)*sc,np.full(17,zb-hc[2]-.002)-.020*q*sc-.010*q*np.cos(a)**2],-1))
    s.add(grid(np.array(P),us=2.5),mat,'head',solid=.005,bevel=.001); s.tube(np.array(P)[-1],.0045,edge,'head',6,us=3); s.tube([hc+A(0,-.008,.118*sc+.010),hc+A(0,-.008,.118*sc+.030)],lambda q:.018*sc*(1-.5*q),gold,'head',12)
    def nk(tt,r): a=PI/2+(tt-.5)*math.radians(236); return hc+np.stack([np.cos(a)*(.116+.0)*sc,np.sin(a)*(.132)*sc,np.full_like(a,zb-hc[2]-.006)],-1),np.stack([np.cos(a),np.sin(a),0*a+.3],-1)
    def dn(tt): a=PI/2+(tt-.5)*math.radians(236); d=np.stack([np.cos(a)*.95*neck,np.sin(a)*.80*neck,-np.ones_like(a)],-1); return d/np.linalg.norm(d,axis=1,keepdims=True)
    lamellar(s,nk,dn,rows,14,mat,'head',step=.040*sc,h=.052*sc,cord=cord,edge=edge,every=1,taper=.0)
    for x in(1,-1): # отвороты
        X=np.linspace(-1,1,7); P=np.array([[hc+A(x*(.150+.050*q+.02*(1-u*u)*q)*sc,-.060*sc+u*.045*sc-.03*q,zb-hc[2]-.035+.075*q+.0*u) for u in X] for q in np.linspace(0,1,5)]); s.add(grid(P[:,::(-1 if x>0 else 1)],us=3),mat,'head',solid=.005,bevel=.001); s.tube(P[-1],.004,edge,'head',6)
    f=hc+A(0,-.140*sc,zb-hc[2]+.020)
    if horns=='side': # большие рога
        for x in(1,-1): q=np.linspace(0,1,12); pts=f+np.stack([x*(.020+.21*np.sin(q*1.75)*sc),-.03*q+.02*q*q,.02+.34*q**1.35*sc],-1); s.tube(pts,lambda u:(.017*(1-u)**.75+.002)*sc,gold,'head',10,flat=.55,us=3)
        s.tube([f+A(0,-.012,0),f+A(0,.010,.01)],.030*sc,gold,'head',16)
    elif horns=='moon': q=np.linspace(-1.95,1.95,22); s.tubes([(f+np.stack([.125*sc*np.sin(q),0*q-.01,.115*sc-.125*sc*np.cos(q)],-1),lambda u:.013*sc*math.sin(min(1,u*1.02)*PI)**.7+.001)],gold,'head',8,flat=.35,cap=True)
    elif horns=='spear': s.tubes([(np.array([f+A(0,-.01,0),f+A(0,-.02,.14*sc),f+A(0,-.005,.27*sc)]),lambda u:.020*sc*(1-u)**.6+.001)],gold,'head',8,flat=.25)
    chinstrap(s,cord)
def oni_horn(s,x,b,d,L,r,mat): q=np.linspace(0,1,9); b=np.array(b); s.tube([b+np.array(d)*L*u+A(0,-.02*math.sin(u*PI),.05*L*u*u*4) for u in q],lambda u:r*(1-u)**.8+.001,mat,'head',10,us=4)
# лица: y(u,v) глубина, прорези hole(u,v)
def face_dead(u,v): # высохший мертвец
    a=np.abs(u); g=gs; y=.056*a**2.4+.028*np.maximum(0,v)**3+.012*np.maximum(0,-v)**4; y-=.020*g(u,.075)*(1-ss(-.10,.36,v))*ss(-.17,-.11,v); y-=.012*g(v-.30,.07)*g(a-.38,.30); y+=.024*g(v-.13,.105)*g(a-.41,.20); y-=.015*g(v+.05-.1*(a-.5),.075)*g(a-.58,.17); y+=.024*g(a-.60,.17)*g(v+.40,.24); y-=.010*g(v+.50,.11)*g(u,.30); y-=.012*g(v+.85,.12)*g(u,.22); y+=.004*np.abs(np.sin(u*26))*g(v+.46,.05)*g(u,.28); return y
def hole_dead(u,v): a=np.abs(u); return np.minimum((np.hypot((a-.41)/.17,(v-.130)/.085)-1)*.085,np.maximum(np.abs(v+.465)-.030*np.maximum(0,1-(a/.30)**2),a-.30))
def face_oni(u,v):
    a=np.abs(u); g=gs; y=.052*a**2.3+.030*np.maximum(0,v)**3; y-=.036*g(u,.13+.05*ss(-.05,.14,-v))*(1-ss(-.05,.35,v))*ss(-.22,-.12,v); y-=.030*g(v-.33-.36*(a-.30),.085)*ss(.05,.18,a)*(1-ss(.70,1.,a)); y+=.022*g(v-.14-.25*(a-.42),.085)*g(a-.42,.22); y-=.022*g(v+.08-.2*(a-.5),.11)*g(a-.55,.2); y-=.020*g(v+.40+.3*a*a,.05)*g(u,.40); y-=.018*g(v+.72,.09)*g(u,.36); y-=.018*g(v+.93,.10)*g(u,.22); y-=.010*g(v-.52-.2*np.cos(a*4),.03)*g(u,.4)+.008*g(v-.66-.18*np.cos(a*4),.03)*g(u,.35); return y
def hole_oni(u,v): a=np.abs(u); return np.minimum((np.hypot((a-.42)/.19,(v-.13-.35*(a-.42))/.060)-1)*.060,np.maximum(np.abs(v+.555+.35*a*a)-.085*np.maximum(0,1-(a/.46)**2)**.7,a-.46))
def face_doll(u,v): # гладкое лицо куклы
    a=np.abs(u); g=gs; y=.058*a**2.3+.030*np.maximum(0,v)**3+.016*np.maximum(0,-v)**3; y-=.016*g(u,.075)*(1-ss(-.10,.30,v))*ss(-.17,-.10,v); y+=.007*g(v-.10,.09)*g(a-.40,.18); y-=.006*g(v+.42,.06)*g(u,.16); y-=.007*g(v+.80,.14)*g(u,.24); y-=.005*g(v+.15,.2)*g(a-.5,.2); return y
def hole_doll(u,v): a=np.abs(u); return np.minimum((np.hypot((a-.39)/.165,(v-.085)/.034)-1)*.034,np.maximum(np.abs(v+.42)-.010*np.maximum(0,1-(a/.14)**2),a-.14))
