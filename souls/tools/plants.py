"""Мелкая растительность и камни дорожки -> game/models/kit/*.glb. venv/bin/python plants.py"""
import env; from env import *
def blade(o,b,a,h,w,lean,mat,n=4,tipc=1.,droop=.35):
    d=A(math.cos(a),math.sin(a),0); s=A(-d[1],d[0],0); P=[]
    for i in range(n): q=i/(n-1); c=b+d*lean*q**1.8+A(0,0,h*(q-droop*lean*q**2.5)); ww=w*(1-q**1.6)*.5+.0006; P.append([c-s*ww,c+s*ww])
    p=o.add(grid(np.array(P),uv=np.array([[(0,i/(n-1)),(1,i/(n-1))] for i in range(n)])),mat,out=False,smooth=180); p.C[:,2]=np.clip(p.P[:,2]/.5,0,1); p.C[:,0]=np.clip(.35+p.P[:,2]/max(h,.01)*.75,0,1); p.C[:,3]=rng.random(); p.N=p.N*.35+A(0,0,.8); return p
def grass(name,n,h,R,w=.012,mat='grass',lean=.5):
    o=O(name)
    for i in range(n): a=rng.random()*TAU; r=R*rng.random()**.6; hh=h*rng.uniform(.5,1.15); blade(o,A(math.cos(a)*r,math.sin(a)*r,-.03),a+rng.normal()*.8,hh,w*rng.uniform(.7,1.3),hh*lean*rng.uniform(.4,1.3),mat)
def susuki():
    o=O('susuki')
    for i in range(34): a=rng.random()*TAU; r=.16*rng.random(); hh=rng.uniform(.7,1.25); blade(o,A(math.cos(a)*r,math.sin(a)*r,-.03),a,hh,.014,hh*.62,'grass_dry',5)
    for i in range(9):
        a=rng.random()*TAU; l=rng.uniform(.10,.35); h=rng.uniform(1.25,1.75); d=A(math.cos(a),math.sin(a),0); P=[d*l*q**2+A(0,0,h*q) for q in np.linspace(0,1,5)]; t=o.tube(P,.003,'grass_dry',3); t.C[:,2]=(t.P[:,2]/1.2).clip(0,1)
        for k in range(11): q=k/10; c=P[-1]-d*l*.35*(1-q)-A(0,0,.32*(1-q)); b=a+rng.normal()*.9; e=blade(o,c,b,.02,.013,.0,'plume',3); L=.16*(1-.4*q); s=A(math.cos(b),math.sin(b),0); PP=np.array([[c+s*L*u*.6+A(0,0,L*(u*.6-.75*u*u))+A(-s[1],s[0],0)*w for w in(-.007*(1.2-u),.007*(1.2-u))] for u in(0,.4,.75,1)]); e=o.add(grid(PP),'plume',out=False,smooth=180); e.C[:,2]=.9; e.N=e.N*.2+A(0,0,.8)
def higan(name,n):
    o=O(name) # паучьи лилии: красные цветы у могил
    for i in range(n):
        a=rng.random()*TAU; r=.32*rng.random()**.5; b=A(math.cos(a)*r,math.sin(a)*r,-.02); h=rng.uniform(.34,.52); top=b+A(rng.normal()*.04,rng.normal()*.04,h); t=o.tube([b,lerp(b,top,.5)+A(.01,0,0),top],.0045,'stem',4); t.C[:,2]=t.P[:,2]
        for k in range(6):
            c=k/6*TAU+rng.random(); d=A(math.cos(c),math.sin(c),0); s=A(-d[1],d[0],0)
            for j in range(3): # лепестки, закрученные назад
                e=d*math.cos(j*.35-.35)+s*math.sin(j*.35-.35); P=np.array([[top+e*(.075*math.sin(u*2.6))+A(0,0,.052*math.sin(u*2.9)-.012*u)+s*w for w in(-.006*(1-u*.7),.006*(1-u*.7))] for u in(0,.35,.7,1)]); p=o.add(grid(P),'higan',out=False,smooth=180); p.C[:,2]=.5; p.N=p.N*.4+A(0,0,.6)
            P=[top,top+d*.05+A(0,0,.035),top+d*.10+A(0,0,.085)]; p=o.tube(P,.0012,'higan',3); p.C[:,2]=.6
def reed():
    o=O('reed')
    for i in range(26): a=rng.random()*TAU; r=.35*rng.random()**.5; hh=rng.uniform(.9,1.9); blade(o,A(math.cos(a)*r,math.sin(a)*r,-.5),a,hh,.018,hh*.22,'grass_dry',4)
    for i in range(5): a=rng.random()*TAU; r=.3*rng.random(); b=A(math.cos(a)*r,math.sin(a)*r,-.5); h=rng.uniform(1.6,2.1); t=o.tube([b,b+A(.03,0,h*.6),b+A(.05,.02,h)],.005,'grass_dry',4); o.loft([ngon(q,6,z,c=(b[0]+.05,b[1]+.02)) for z,q in((b[2]+h-.20,.004),(b[2]+h-.18,.013),(b[2]+h-.05,.013),(b[2]+h-.03,.003))],'cattail')
def leafm():
    o=O('leaf') # один лист клёна: семь лопастей
    L=[(-150,.42),(-100,.72),(-50,.95),(0,1.),(50,.95),(100,.72),(150,.42)]; V=[A(0,0,0)]; pts=[]
    for i,(a,l) in enumerate(L):
        a=math.radians(a+90); pts.append(A(math.cos(a),math.sin(a),0)*l*.042+A(0,0,-.010*l)); 
        if i<6: b=math.radians((L[i][0]+L[i+1][0])/2+90); pts.append(A(math.cos(b),math.sin(b),0)*.015+A(0,0,.002))
    V+=pts; F=[(0,i,i+1) for i in range(1,len(pts))]; o.add((np.array(V),F,[(V[i][0]*12+.5,V[i][1]*12+.5) for f in F for i in f]),'leaf',out=False,smooth=0); o.add((np.array([A(-.001,-.004,0),A(.001,-.004,0),A(.001,-.034,.006)]),[(0,1,2)],[(.5,.5)]*3),'leaf',out=False,smooth=0)
def lowtree():
    for nm,m,h in(('cedar_l0','lf_cedar',19),('cedar_l1','lf_cedar',15),('pine_l0','lf_pine_snow',11)):
        o=O(nm); o.tube([A(0,0,-1),A(.1,0,h*.5),A(0,0,h)],lambda q:.34*(1-.9*q),'bark',5,us=.55); z=h*.22; k=0
        while z<h: q=(z/h-.22)/.78; a=k*2.4; L=(h*.20)*(1-q)**.8+.7; card(o,A(0,0,z),A(math.cos(a),math.sin(a),-.18),A(0,0,1),L,L*1.15,m,k%4,.18,n=1); z+=h*.040; k+=1
        soft(o,A(0,0,h*.5))
    o=O('bamboo_l')
    for k in range(7):
        a=rng.random()*TAU; b=A(math.cos(a),math.sin(a),0)*1.2*rng.random()**.5; h=rng.uniform(7,11); l=rng.normal(size=2)*.8; cen=lambda z:b+A(l[0]*max(0,z/h)**2.2,l[1]*max(0,z/h)**2.2,z); t=o.tube([cen(z) for z in np.linspace(-.3,h,5)],lambda q:.045*(1-.7*q),'bamboo_g',3); t.C[:,2]=.5*(t.P[:,2]/h).clip(0,1)**2
        for z in(h*.6,h*.78,h*.95): a=rng.random()*TAU; card(o,cen(z),A(math.cos(a),math.sin(a),.2),A(0,0,1)+.4*rng.normal(size=3),1.9,1.6,'lf_bamboo',k%4,.4,n=1)
    soft(o,A(0,0,5),.6)
    for nm,m in(('maple_l',"lf_maple"),):
        o=O(nm); o.tube([A(0,0,-.5),A(.2,.1,1.6),A(0,.2,3)],lambda q:.14*(1-.6*q),'bark_m',5)
        for k in range(16): a=k*2.4; e=rng.random(); d=A(math.cos(a),math.sin(a),.25); card(o,A(0,0,2.4+1.4*e)+d*.5,d,A(0,0,1)+.4*rng.normal(size=3),1.9*(1.2-e*.6),1.9,m,k%4,.2,n=1)
        soft(o,A(0,0,2.6))
def flat(p): # верх плиты плоский: без «подушки» от сглаженных кромок
    m=p.N[:,2]>.55; N=p.N[m]*A(.16,.16,1); p.N[m]=N/np.linalg.norm(N,axis=1)[:,None]
def slabs():
    for i in range(4): o=O('slab%d'%i); o.slabs([o.slab(A(0,0,-.12),(1,1,.24),'',i*3+1,(5,4,2),r=.035,amp=.011)],'stair'); [flat(p) for p in o.p]
    for i in range(3): o=O('peb%d'%i); o.rock((0,0,.0),(.16,.12,.10),'stone',i+3,1)
def extra():
    o=O('cloth_red') # выцветшая лента на ветке
    P=np.array([[A(.05*(u-.5),.012*math.sin(v*7+u),-.62*v) for u in(0,.5,1)] for v in np.linspace(0,1,9)]); m=o.add(grid(P,us=3),'bib',out=False); m.C[:,2]=np.clip(-m.P[:,2]/.6,0,1)
    o=O('chime') # бубенец на шнуре
    o.tube([A(0,0,0),A(0,0,-.16)],.003,'bib',4); o.loft([ngon(r,14,z) for z,r in((-.16,.006),(-.165,.018),(-.18,.026),(-.196,.026),(-.21,.018),(-.217,.006))],'gold')
    o=O('scroll'); o.loft([[A(x,math.cos(t)*r,math.sin(t)*r+.03) for t in np.arange(10)/10*TAU] for x,r in((-.12,.022),(.12,.022))],'paper'); o.loft([[A(x,math.cos(t)*r,math.sin(t)*r+.03) for t in np.arange(8)/8*TAU] for x,r in((-.145,.010),(.145,.010))],'wood_dark'); o.tube([A(0.,math.cos(t)*.024,.03+math.sin(t)*.024) for t in np.linspace(0,TAU,12)],.004,'bib',4)
    o=O('gourd'); o.loft([ngon(r,14,z) for z,r in((0,.03),(.01,.052),(.045,.066),(.085,.055),(.11,.032),(.13,.038),(.155,.036),(.175,.016),(.20,.014))],'saya'); o.loft([ngon(r,8,z) for z,r in((.198,.012),(.225,.011))],'wood_old'); o.tube([A(math.cos(t)*.034,math.sin(t)*.034,.112) for t in np.linspace(0,TAU,12)],.005,'bib',4)
    o=O('doll') # тряпичная кукла Судзу
    o.loft([ngon(r,12,z) for z,r in((0,.055),(.02,.06),(.10,.035),(.13,.022))],'bib'); o.rock((0,0,.155),(.055,.05,.06),'paper',2,2); o.rock((0,.008,.170),(.064,.056,.05),'dark',3,2)
    for s in(1,-1): o.tube([A(s*.02,0,.115),A(s*.07,-.01,.085)],.014,'bib',6)
    o=O('driftwood'); 
    for k in range(5): a=rng.random()*TAU; o.tube([A(0,0,.02),A(math.cos(a)*.5,math.sin(a)*.5,.08+.1*rng.random()),A(math.cos(a)*1.1,math.sin(a)*1.1,.04)],lambda q:.05*(1-.7*q),'wood_old',6)
    o=O('halfwall') # обломок стены
    P=np.array([[A(-1.2+2.4*u,0,-.2+(1.1+.5*nz(u*3,2,1)+.25*nz(u*11,1,1))*v) for u in np.linspace(0,1,17)] for v in np.linspace(0,1,7)]); o.add(grid(P,us=.5),'plaster',solid=.30,smooth=40); o.cbox((0,0,.5),(2.4,.4,1.3))
    o=O('stake'); o.tube([A(0,0,-.6),A(.03,.02,.5),A(0,.05,1.25)],lambda q:.06*(1-.25*q),'wood_wet',8)
def torch():
    o=O('drawbridge'); 
    for i in range(27): o.beam((-1.1,.12+i*.30,0),(1.1,.12+i*.30,0),.285,.06,'wood_old',.008,n=3)
    for x in(-.85,.85): o.beam((x,0,-.11),(x,8.1,-.11),.16,.18,'wood_dark',n=4)
    for x in(-1.02,1.02): o.beam((x,0,.05),(x,8.1,.05),.05,.08,'iron_w')
    o.cbox((0,4.05,-.08),(2.2,8.1,.24))
    o=O('winch'); 
    for x in(-.5,.5): o.beam((x,0,-.8),(x,0,1.2),.16,.20,'wood_dark')
    o.loft([[A(x,math.cos(t)*r,.95+math.sin(t)*r) for t in np.arange(12)/12*TAU] for x,r in((-.6,.13),(.6,.13))],'wood_old'); o.tube([A(-.25+.02*i,math.cos(i*.9)*.155,.95+math.sin(i*.9)*.155) for i in range(26)],.022,'rope',6); o.tube([A(.6,0,.95),A(.74,0,.95),A(.74,.12,.62),A(.90,.12,.60)],.022,'iron_w',7); o.cbox((0,0,.5),(1.3,.4,1.6))
FS=dict(grass0=lambda:grass('grass0',46,.34,.30),grass1=lambda:grass('grass1',34,.22,.26),grass2=lambda:grass('grass2',52,.55,.34,.013,'grass',.6),snowgrass=lambda:grass('grass3',28,.30,.25,.012,'grass_dry'),susuki=susuki,higan=lambda:[higan('higan0',7),higan('higan1',4)],reed=reed,leafm=leafm,lowtree=lowtree,slabs=slabs,extra=extra,torch=torch)
if __name__=='__main__':
    import env as E, time
    sys.modules['__main__'].rng=E.rng
    jp=G+'/../tools/out/kit.json'; js=json.load(open(jp))
    for f in (sys.argv[1:] or FS):
        t=time.time(); reset(); KIT.clear(); FS[f]()
        for n,o in KIT.items():
            solid=[p for p in o.p if p.mat not in('grass','grass_dry','plume','higan','stem','leaf') and not p.mat.startswith('lf_')]
            if solid and f not in('higan',): bake_ao(solid,rays=14,dist=.4)
            for p in o.p:
                if p.mat.startswith('lf_'): p.C[:,0]=np.clip(.45+.55*(np.linalg.norm(p.P[:,:2],axis=1)/2.2),0,1); p.C[:,1]=0
            g=GLB(); g.mesh(n,o.p); g.save(f'{G}/../tools/out/kit/{n}.glb'); V=np.concatenate([p.P for p in o.p]); js[n]=dict(col=o.c,tris=tris(o.p),lo=V.min(0).round(3).tolist(),hi=V.max(0).round(3).tolist(),mats=sorted({p.mat for p in o.p})); print(n,js[n]['tris'],end='; ',flush=True)
    json.dump(js,open(jp,'w'))
