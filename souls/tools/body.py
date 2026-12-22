"""Скелет взрослых пропорций, поза лепки и общие части тел: ноги, руки, кисти, пластинчатый доспех, пряди."""
from kit import *
import mathutils
PROP=dict(leg=2.36,thigh=.62,uarm=.86,larm=1.14,sho=.90,spine=.86,neck=.92)
class Char:
    def __init__(s,name,prop=None,down=66,elbow=12,fwd=6):
        reset(); s.name=name; q=dict(PROP); q.update(prop or {}); s.prop=q; s.rng=np.random.default_rng(q.get('seed',7))
        bpy.ops.import_scene.gltf(filepath=SRC); arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
        old={b.name:(b.head_local.copy(),b.matrix_local.to_3x3().copy(),b.parent.name if b.parent else None) for b in arm.data.bones}
        for o in list(bpy.data.objects): bpy.data.objects.remove(o)
        for a in list(bpy.data.actions): bpy.data.actions.remove(a)
        def sc(n):
            if n.startswith(('lowerleg','foot')): return q['leg']
            if n.startswith('upperleg'): return q['thigh']
            if n.startswith('wrist'): return q['larm']
            if n.startswith('lowerarm'): return q['uarm']*1.12/.86
            if n.startswith('upperarm'): return q['sho']
            if n=='head': return q['neck']
            if n in('spine','chest'): return q['spine']
            return 1.
        s.B=[]; s.N={}; s.R={}; s.par={}
        for n in old:
            if 'IK' in n or 'control' in n or n.startswith('handslot'): continue
            h,R,p=old[n]
            if n=='hips': an=old['foot.l'][0].z; u=old['upperleg.l'][0].z; H=Vector((h.x,h.y,(h.z-u)+(u-an)*q['leg']+an)); s.hipscale=q['leg']
            elif p: H=s.N[p]+(h-old[p][0])*sc(n)
            else: H=h.copy()
            s.N[n]=H; s.R[n]=R; s.par[n]=p; s.B.append(n)
        s.chains={}; s.parts=[]; s.A={}
        for k in 'lr':
            x=1 if k=='l' else -1; h=s.N['hand.'+k]; g=h+Vector((x*.086,0,-.030)); s.N['grip.'+k]=g; s.R['grip.'+k]=old['handslot.'+k][1]; s.par['grip.'+k]='hand.'+k; s.B.append('grip.'+k)
            for nm,o in(('fa',(.078,0,.004)),('fb',(.112,0,-.012)),('th',(.030,-.036,-.012))): s.bone(nm+'.'+k,'hand.'+k,h+Vector((x*o[0],o[1],o[2])),h+Vector((x*(o[0]+.03),o[1],o[2])))
        s.par['fb.l']='fa.l'; s.par['fb.r']='fa.r'
        s.pose={'upperarm.l':[('Y',down),('Z',-fwd)],'upperarm.r':[('Y',-down),('Z',fwd)],'lowerarm.l':[('X',-elbow)],'lowerarm.r':[('X',-elbow)]}; s.solve()
    def bone(s,n,parent,h,t,world=True):
        """Кость в мировых координатах позы покоя; ось Y кости идёт от h к t."""
        h,t=Vector(h),Vector(t); y=(t-h).normalized(); x=Vector((1,0,0)) if abs(y.x)<.9 else Vector((0,1,0)); z=x.cross(y).normalized(); x=y.cross(z); s.N[n]=h; s.R[n]=Matrix((x,y,z)).transposed(); s.par[n]=parent; s.B.append(n)
    def chain(s,name,parent,pts,**kw):
        """Пружинная цепочка по точкам в позе лепки. Последняя точка — конец последней кости."""
        s.solve(); M=s.A[parent].inverted(); P=[M@Vector(p) for p in pts]; pr=parent; ns=[]
        for i in range(len(P)-1): n='%s_%d'%(name,i); s.bone(n,pr,P[i],P[i+1]); pr=n; ns.append(n)
        s.chains[name]=dict(bones=ns,tip=(P[-1]-P[-2]).length,**kw); s.solve(); return ns
    def solve(s):
        s.A={}
        for n in s.B:
            p=s.par[n]; M=s.A[p].copy() if p else Matrix(); 
            if n in s.pose:
                h=M@s.N[n]; R=Matrix()
                for ax,d in s.pose[n]: R=Matrix.Rotation(math.radians(d),4,ax)@R
                M=Matrix.Translation(h)@R@Matrix.Translation(-h)@M
            s.A[n]=M
        s.idx={n:i for i,n in enumerate(s.B)}; s.AM=np.array([np.array(s.A[n]) for n in s.B])
    def at(s,n): return np.array(s.A[n]@s.N[n])
    def topose(s,P,b): M=np.array(s.A[b]); P=np.asarray(P,float); return P@M[:3,:3].T+M[:3,3]
    def weights(s,P,w):
        d=w(P) if callable(w) else {w:1.} if isinstance(w,str) else w; W=np.zeros((len(P),len(s.B)))
        for b,x in d.items(): W[:,s.idx[b]]+=np.maximum(x,0)
        return W
    def add(s,g,mat,w,space='pose',flex=0,rnd=None,**kw):
        V,F,U=g; p=Part(V,F,U,mat,**kw); W=s.weights(p.P,w); k=np.argsort(-W,1)[:,:4]; ww=np.take_along_axis(W,k,1); ww[ww<.004]=0; ww/=ww.sum(1,keepdims=True)+1e-12; p.J=k; p.JW=ww
        if space=='rest': M=np.einsum('ij,ijkl->ikl',ww,s.AM[k]); p.P=np.einsum('ijk,ik->ij',M[:,:3,:3],p.P)+M[:,:3,3]; p.N=np.einsum('ijk,ik->ij',M[:,:3,:3],p.N)
        p.C[:,2]=flex(p.P) if callable(flex) else flex
        p.C[:,3]=s.rng.random() if rnd is None else rnd(p) if callable(rnd) else rnd
        s.parts.append(p); return p
    def tube(s,path,r,mat,w,n=8,flat=1.,us=1.,**kw): return s.add(grid(tubeP(path,r,n,flat),True,True,us),mat,w,**kw)
    def tubes(s,items,mat,w,n=4,flat=.4,us=4,flex=0,space='pose',cap=False,smooth=80):
        """Много прядей одной частью: [(path,r)]. Случайное число пряди — в альфе цвета."""
        VV=[];FF=[];UU=[];ID=[];o=0;by={}
        for k,(path,r) in enumerate(items):
            V,F,U=grid(tubeP(path,r,n,flat),True,cap,us); VV.append(V); x=.137*k; FF+=[tuple(i+o for i in f) for f in F]; UU+=[(a*.35+x,b) for a,b in U]; o+=len(V); ID.append(np.full(len(V),(k*.618)%1))
        V=np.concatenate(VV); idv=np.concatenate(ID); p=s.add((V,FF,UU),mat,w,space=space,flex=flex,rnd=0,smooth=smooth)
        from scipy.spatial import cKDTree
        ref=V if space=='pose' else None
        if ref is not None: p.C[:,3]=idv[cKDTree(V).query(p.P)[1]]
        else: p.C[:,3]=s.rng.random()
        return p
    def collider(s,extra=(),parts=(),fat=0,skirt=None):
        """Грубое тело для ткани, в позе лепки."""
        g=[]; N=s.N; q=s.prop.get('bulk',1.)+fat
        for k in 'lr':
            a,b,c=[s.at(x+k) for x in('upperleg.','lowerleg.','foot.')]
            g.append(tubeP([a+A(0,0,.05),lerp(a,b,.3),lerp(a,b,.7),b,lerp(b,c,.35),c],A(.095,.092,.075,.062,.062,.045)*q,14))
            a,b,c,d=[s.at(x+k) for x in('upperarm.','lowerarm.','wrist.','hand.')]; g.append(tubeP([lerp(a,b,-.12),a,lerp(a,b,.5),b,lerp(b,c,.4),c,d,d+(d-c)*1.2],A(.05,.068,.058,.05,.05,.036,.04,.035)*q,14))
        h,c,n=N['hips'].z,N['chest'].z,N['upperarm.l'].z; sh=abs(N['upperarm.l'].x)
        g.append(np.array([ring((0,.004,z),rx,ry,24,p=.92) for z,rx,ry in((h-.06,.10,.09),(h,.150*q,.115*q),(h+.10,.146*q,.112*q),(c-.15,.138*q,.104*q),(c,.160*q,.118*q),(n-.02,.170*q,.112*q),(n+.055,.120*q,.085*q),(n+.10,.062,.062),(N['head'].z+.06,.055,.058))]))
        if skirt: g.append(np.array([ring((0,0,0),rx,ry,28,z=z) for z,rx,ry in skirt]))
        Vs=[];Ts=[];o=0
        for P in g:
            V,F,_=grid(P,True,True); Vs.append(V)
            for f in F:
                for i in range(1,len(f)-1): Ts.append((f[0]+o,f[i]+o,f[i+1]+o))
            o+=len(V)
        for p in parts: Vs.append(p.P); Ts+=[tuple(x) for x in (p.T+o).tolist()]; o+=len(p.P)
        for V,T in extra: Vs.append(V); Ts+=[tuple(x) for x in (np.asarray(T)+o).tolist()]; o+=len(V)
        return np.concatenate(Vs),np.array(Ts)
    def finish(s,out,ao=True,scale=None,rays=22):
        if ao: bake_ao(s.parts,rays=rays)
        g=GLB(); s.solve()
        for p in s.parts:
            M=np.linalg.inv(np.einsum('ij,ijkl->ikl',p.JW,s.AM[p.J])); p.PP=p.P; p.P=np.einsum('ijk,ik->ij',M[:,:3,:3],p.P)+M[:,:3,3]; p.N=np.einsum('ijk,ik->ij',M[:,:3,:3],p.N)
        W={n:Matrix.Translation(s.N[n])@s.R[n].to_4x4() for n in s.B}; base=len(g.j['nodes'])
        for n in s.B:
            p=s.par[n]; L=(W[p].inverted()@W[n]) if p else QY@W[n]; t,r,_=L.decompose(); g.j['nodes'].append({'name':n,'translation':list(t),'rotation':[r.x,r.y,r.z,r.w],'children':[]})
        for i,n in enumerate(s.B):
            if s.par[n]: g.j['nodes'][base+s.idx[s.par[n]]]['children'].append(base+i)
        for x in g.j['nodes']:
            if not x.get('children'): x.pop('children',None)
        g.j['scenes'][0]['nodes'].append(base+s.idx['root'])
        I=np.array([np.array((QY@W[n]).inverted()).T for n in s.B]).astype('f').reshape(len(s.B),16); g.j['skins']=[{'joints':[base+i for i in range(len(s.B))],'inverseBindMatrices':g.acc(I,5126,'MAT4'),'skeleton':base+s.idx['root']}]
        g.mesh(s.name,s.parts,0); g.save(out)
        meta=dict(hipscale=s.hipscale/2.2 if 0 else s.hipscale,chains={k:v for k,v in s.chains.items()},hips=s.N['hips'].z,height=s.N['head'].z+.26,**getattr(s,'extra',{})); json.dump(meta,open(out.replace('.glb','.json'),'w'))
        by={}
        for p in s.parts: by[p.mat]=by.get(p.mat,0)+len(p.T)
        print(s.name,'TRIS',sum(by.values()),by)
# ---------- веса
def tw(s): # торс
    h,sp,c=s.N['hips'].z,s.N['spine'].z,s.N['chest'].z
    def f(P): z=P[:,2]; a=ss(sp-.09,sp+.06,z); b=ss(c-.08,c+.06,z); return {'hips':1-a,'spine':a*(1-b),'chest':a*b}
    return f
def side(b,x): return b+('.l' if x>0 else '.r')
def armrest(s,k): # вес руки в позе покоя (вдоль X)
    x=1 if k=='l' else -1; ua=abs(s.N['upperarm.l'].x); la=abs(s.N['lowerarm.l'].x)
    def f(P): X=P[:,0]*x; a=ss(ua-.07,ua+.07,X); b=ss(la-.05,la+.05,X); return {'chest':1-a,'upperarm.'+k:a*(1-b),'lowerarm.'+k:a*b}
    return f
def armpose(s,k,spread=.075): # вес руки в позе лепки: по проекции на ось руки
    a,b,c=[s.at(n+k) for n in('upperarm.','lowerarm.','wrist.')]; d=(b-a)/np.linalg.norm(b-a); e=(c-b)/np.linalg.norm(c-b)
    def f(P): u=(P-a)@d; v=(P-b)@e; o=ss(-.05,.09,u+ .25*np.abs((P-a)[:,0]-0)*0); t=ss(-spread*.7,spread*.7,v); x=np.abs(P[:,0]); o=o*ss(abs(a[0])-.05,abs(a[0])+.07,x+.25*np.maximum(0,a[2]-P[:,2])); return {'chest':1-o,'upperarm.'+k:o*(1-t),'lowerarm.'+k:o*t}
    return f
def legw(s,k):
    kz=s.N['lowerleg.'+k].z; hz=s.N['upperleg.'+k].z
    def f(P): z=P[:,2]; a=ss(kz-.075,kz+.075,z); h=ss(hz-.13,hz+.06,z); return {'lowerleg.'+k:1-a,'upperleg.'+k:a*(1-h),'hips':a*h}
    return f
# ---------- общие части
def lamellar(s,path,down,rows,nl,mat,w,step=.047,h=.060,cord='cord',edge='edge',seg=4,taper=0,lace=True,solid=.0045,dent=.0025,missing=.05,space='pose',flare=.006,us=2.2,every=1):
    """Ряды пластин: зубчатый верх, выгнутая пластина, окантовка, парная шнуровка. path(t,r)->(P,N) вектором по t."""
    C=nl*seg+1; laces=[];rims=[]; q=np.array([0,.12,.45,.8,1.]); rng=s.rng
    for r in range(rows):
        k=1+taper*r; t=.5+(np.arange(C)/(C-1)-.5)*k; p,n=path(t,r); d=down(t); fr=np.arange(C)/(C-1)*nl; sc=.005*np.sqrt(np.abs(np.sin(fr*PI))); P=[]
        lam=.0016*np.cos(fr*TAU) # каждая пластинка чуть выпуклая
        for j,qq in enumerate(q):
            b=.0055*math.sin(qq*PI)+flare*qq+lam; dn=dent*vnz(t*9,np.full(C,r*2.3),np.full(C,qq*1.5))+dent*.7*vnz(t*31,np.full(C,r*1.7),np.full(C,qq*3))
            P.append(p+d*(r*step+qq*h-(sc if j==0 else 0))[...,None]+n*(b+dn+.002*(r%2))[...,None])
        P=np.array(P); s.add(grid(P,us=us),mat,w,solid=solid,smooth=42,space=space)
        if edge: rims.append((P[-1],.0032))
        if lace:
            t0=.5+((np.arange(nl)+.5)/nl-.5)*k; p,n=path(t0,r); p2,_=path(np.minimum(1.2,t0+.01),r); tv=p2-p; tv/=np.linalg.norm(tv,axis=1,keepdims=True)+1e-9; d=down(t0)
            for c in range((r%2)*(every>1),nl,every):
                for dt in(-1,1):
                    if rng.random()<missing: continue
                    pp=p[c]+tv[c]*dt*.0062; a=pp+d[c]*(r*step+h*.52); b=pp+d[c]*(r*step+h*(1.20 if r<rows-1 else .92)); o=n[c]*(.0105+flare*.8); laces.append(([a+n[c]*.003,a+o+d[c]*.004,(a+b)/2+o*1.18+tv[c]*.0025*rng.normal(),b+o*1.05-d[c]*.004,b+n[c]*.003],.0030))
    if laces and cord: s.tubes(laces,cord,w,4,flat=.7,us=6,space=space)
    if rims: s.tubes(rims,edge,w,5,flat=.9,us=2,space=space,cap=True)
def hand(s,k,mat='glove',size=1.,plate='lacquer',claw=0,claw_mat=None):
    """Кисть, сомкнутая на рукояти вдоль Y; пальцы на двух костях, чтобы их можно было разжать."""
    x=1 if k=='l' else -1; h=np.array(s.N['hand.'+k]); g=np.array(s.N['grip.'+k]); hb='hand.'+k; S=size
    def hp(a,y,z): return h+A(x*a*S,y*S,z*S)
    P=[]
    for a,wy,wz,zc in((-.030,.025,.022,0),(-.012,.027,.022,0),(.010,.033,.021,.001),(.035,.040,.019,.003),(.060,.043,.0175,.004),(.080,.042,.0165,.002),(.088,.036,.011,-.002)):
        t=np.arange(18)/18*TAU; P.append(np.stack([np.full(18,h[0]+x*a*S),h[1]+np.cos(t)*wy*S*(1-.04*np.cos(3*t)),h[2]+(zc+np.sin(t)*wz*(1-.25*(np.sin(t)<0)))*S],-1))
    s.add(grid(np.array(P),True,True,4),mat,{'hand.'+k:1},space='rest')
    gz=(g-h)[2]/S; gx=abs((g-h)[0])/S; R=.0175+.0085
    for i in range(4):
        y=-.0335+i*.0222; ln=(1.0,1.09,1.05,.90)[i]; r0=(.0100,.0105,.0101,.0088)[i]; an=np.radians(np.linspace(112,112-268*ln,15)); pts=[hp(gx+math.cos(a)*R*1.02,y+.002*(i-1.5)*math.sin(a),gz+math.sin(a)*R) for a in an]
        kn=lambda q,r0=r0:r0*S*(1-.20*q)*(1+.10*math.exp(-((q-.30)/.06)**2)+.09*math.exp(-((q-.63)/.05)**2))*(1 if q<.96 else .72)
        fa,fb=np.array(s.N['fa.'+k]),np.array(s.N['fb.'+k])
        def w(P,an=an): q=np.degrees(np.arctan2(P[:,2]-g[2],(P[:,0]-g[0])*x)); q=np.where(q<-160,q+360,q); a=ss(100,70,q)*(q<150); b=ss(25,-5,q)*(q<150); b=np.where(q>=150,1,b); a=np.where(q>=150,1,a); return {'hand.'+k:1-a,'fa.'+k:a*(1-b),'fb.'+k:b}
        s.tube(pts,kn,mat,w,10,us=6,space='rest')
        if claw: 
            e=pts[-1]; d=(pts[-1]-pts[-2]); d/=np.linalg.norm(d); s.tube([e-d*.006,e+d*claw*.5,e+d*claw+A(0,0,.008)],lambda q:.0055*S*(1-.9*q),claw_mat or mat,'fb.'+k,6,space='rest')
    s.tube([hp(.006,-.026,-.004),hp(.028,-.043,-.012),hp(.052,-.050,-.026),hp(.076,-.046,-.045),hp(.094,-.036,-.054)],lambda q:.0135*S*(1-.30*q)*(1+.12*math.exp(-((q-.55)/.1)**2)),mat,{'th.'+k:1},10,us=6,space='rest')
    if plate: # тэкко — пластина на тыльной стороне
        Y=np.linspace(-.036,.036,9); X=np.linspace(-.018,.070,8); P=np.array([[hp(a,y*(1-.25*(a>.05)*(a-.05)/.02*.5),.0225+.007*(1-(y/.042)**2)-.18*max(0,a-.045)**1.4+.0012*nz(a*60,y*50,x)) for y in Y] for a in X]); s.add(grid(P,us=3),plate,hb,solid=.0035,bevel=.0012,space='rest')
        s.tubes([([hp(a,y,.030-.6*y*y*8*0) for a in(.004,.020)],.0028) for y in(-.02,.0,.02)],'cord',hb,5,us=6,space='rest')
def foot(s,k,mat='wrap',sandal='straw',size=1.):
    x=1 if k=='l' else -1; cx=s.N['foot.'+k].x; an=s.N['foot.'+k]; 
    def wf(P): a=ss(-.055,-.10,P[:,1]); return {'foot.'+k:1-a,'toes.'+k:a}
    S=size; prof=[(.104,.014,.020,.040),(.098,.029,.034,.045),(.075,.036,.046,.052),(.045,.037,.058,.062),(.010,.035,.055,.060),(-.03,.038,.043,.048),(-.07,.043,.033,.038),(-.105,.044,.026,.031)]
    P=[]
    for y,hw,h,zc in prof: t=np.arange(22)/22*TAU; P.append(np.stack([cx+x*.006*(y<-.02)+np.cos(t)*hw*S,np.full(22,y*S),np.maximum(.012,(zc+np.sin(t)*h)*S)],-1))
    s.add(grid(np.array(P),True,True,3),mat,wf,space='rest')
    for a,b,r in((-.0225*x,.0215,.034),(.020*x,.0265,.024)) : # раздельный носок таби: большой палец и остальные
        big=a*x<0; c0=cx+x*.006+ (a if not big else a); P=[]
        for y,m,zz in((-.095,1,.030),(-.125,1.02,.027),(-.150,.92,.024),(-.168,.62,.021),(-.174,.2,.019)): t=np.arange(14)/14*TAU; P.append(np.stack([c0+np.cos(t)*(.0185 if big else .0265)*m*S,np.full(14,(y-(0 if big else -.004))*S),np.maximum(.012,(zz+np.sin(t)*.021*m)*S)],-1))
        s.add(grid(np.array(P),True,True,3),mat,{'toes.'+k:1},space='rest')
    if sandal:
        P=[]
        for z in(-.006,.002,.012): t=np.arange(40)/40*TAU; P.append(np.stack([cx+x*.005+np.cos(t)*(.049+.003*(z==.002))*(1-.12*np.sin(t))*S,(-.032+np.sin(t)*.148)*S,z+.003*np.sin(t*40)],-1))
        s.add(grid(np.array(P),True,True,5),sandal,wf,space='rest')
        for yy,rr in((-.082,.046),(-.025,.050),(.030,.061)): s.tube([A(cx+x*.004+math.cos(t)*.046*S,(yy+.018*math.cos(2*t))*S,(.010+math.sin(t)*rr*1.25)*S) for t in np.linspace(0,PI,14)],.0048,sandal,wf,6,us=8,space='rest')
        s.tube([A(cx+math.cos(t)*.047,.036+math.sin(t)*.056*1.05,.095+.006*math.sin(t)) for t in np.linspace(0,TAU,20)],.0050,sandal,'foot.'+k,6,us=8,space='rest')
def shin(s,k,wrap='wrap',splint='lacquer',top=.36,cord='cord',nsp=5):
    x=1 if k=='l' else -1; cx=s.N['foot.'+k].x; ay=s.N['foot.'+k].y; ll='lowerleg.'+k; K=s.N['lowerleg.'+k]; an=.10
    zs=[.075,.10,.14,.20,.26,.31,top]; rr=[.043,.041,.043,.051,.057,.057,.055]
    cen=lambda z:A(cx,interp(z,[an,K.z],[ay-.004,K.y+.012]),z); R=lambda z:interp(z,zs,rr)
    Z=np.linspace(top,.072,36); t=np.arange(26)/26*TAU; P=[]
    for i,z in enumerate(Z): P.append(cen(z)+np.stack([np.cos(t)*(R(z)+.0028*(((z*38+t/TAU*.9)%1)**2)+.0012*np.sin(t*7+z*90)),np.sin(t)*(R(z)*1.10+.0028*(((z*38+t/TAU*.9)%1)**2)),np.zeros(26)],-1)) # намотка внахлёст
    s.add(grid(np.array(P),True,False,2.5),wrap,ll,space='rest')
    if splint:
        for j in range(nsp):
            a=-PI/2+(j-(nsp-1)/2)*.40; L=[]; W_=[]
            Zs=np.linspace(top-.012,.125,9); P=[]
            for z in Zs:
                r=R(z)+.0085; ta=.0125*(1-.30*abs((z-.25)/.13)**2); row=[]
                for u in(-1,-.5,0,.5,1): b=a+u*ta/r; row.append(cen(z)+A(math.cos(b)*r*(1+.03*(1-u*u)*3*.4),math.sin(b)*r*1.10*(1+.03*(1-u*u)*3*.4),0))
                P.append(row)
            s.add(grid(np.array(P)[:,::-1],us=2),splint,ll,solid=.004,bevel=.0012,space='rest')
        for z in(top-.05,.19): t=np.linspace(0,TAU,26); r=R(z)+.016; s.tube(cen(z)+np.stack([np.cos(t)*r,np.sin(t)*r*1.08,.002*np.sin(t*5)],-1),.0030,cord,ll,6,us=5,space='rest')
def kote(s,k,base='sleeve_in',splint='steel',cord='cord',n=7,x0=None):
    """Предплечье: ткань со стёжкой и железные шины."""
    x=1 if k=='l' else -1; la,wr=abs(s.N['lowerarm.l'].x),abs(s.N['wrist.l'].x); z=s.N['wrist.l'].z; hd=abs(s.N['hand.l'].x); lb='lowerarm.'+k; L=hd-la
    X=np.linspace(la-.05,hd-.004,26); R=interp(X,[la-.05,la,la+.06,la+.16,wr,hd],[.049,.050,.051,.045,.034,.031]); t=np.arange(24)/24*TAU
    P=np.array([np.stack([np.full(24,x*a),.004+np.cos(t)*(r+.0012*np.sin(t*12)),z+np.sin(t)*(r+.0012*np.sin(t*12))*.94],-1) for a,r in zip(X,R)])
    s.add(grid(P,True,False,3),base,armrest(s,k),space='rest')
    if splint:
        for j in range(n):
            a=PI/2+(j-(n-1)/2)*.42; P=[]
            for q in np.linspace(la+.035,wr+.01,8):
                r=float(interp(q,[la,la+.06,la+.16,wr,hd],[.050,.051,.045,.034,.031]))+.005; row=[]; tt=.0095*(1-.25*(q-la)/L)
                for u in(-1,-.4,.4,1): b=a+u*tt/r; row.append(A(x*q,.004+math.cos(b)*(r+.002*(1-u*u)),z+math.sin(b)*(r+.002*(1-u*u))*.94))
                P.append(row)
            s.add(grid(np.array(P),us=3),splint,lb,solid=.003,bevel=.001,space='rest')
        for q in(la+.055,la+.12,wr-.01): r=float(interp(q,[la,la+.06,la+.16,wr,hd],[.050,.051,.045,.034,.031]))+.0105; t=np.linspace(0,TAU,24); s.tube(np.stack([np.full(24,x*q)+.0015*np.sin(t*4),.004+np.cos(t)*r,z+np.sin(t)*r*.94],-1),.0036,cord,lb,6,us=5,space='rest')
def lathe(s,c,prof,mat,w,n=20,us=3,space='pose',ax=None,**kw):
    """prof: [(z,r)] вокруг вертикали или оси ax."""
    P=np.array([ring((0,0,z),r,r,n) for z,r in prof]); 
    if ax is not None: M=np.array(Vector((0,0,1)).rotation_difference(Vector(ax)).to_matrix()); P=P@M.T
    return s.add(grid(P+np.asarray(c),True,True,us),mat,w,space=space,**kw)
def strands(s,col,starts,length,mat,w,off=.012,seg=7,r=.004,grav=.35,n=3,flat=.35,jit=.10,flex=None,us=4,chunk=None):
    """Пряди, стекающие по телу: старт и направление, шаг за шагом, с выталкиванием из коллайдера."""
    V,T=np.asarray(col[0]),np.asarray(col[1]); T=T[np.linalg.norm(np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]),axis=1)>1e-8]; B=BVHTree.FromPolygons(V.tolist(),T.tolist()); it=[]; rng=s.rng
    for i,(p,d,o) in enumerate(starts):
        L=length(i) if callable(length) else length; p=Vector(p); d=Vector(d).normalized(); st=L/(seg-1); pts=[]; j=Vector(rng.normal(size=3))*jit; of=off+o
        for k in range(seg):
            q,nn,_,_=B.find_nearest(p,.35)
            if q is not None and nn.length>.5 and np.isfinite(nn).all():
                e=p-q; 
                if e.dot(nn)<of: p=q+nn*of; d=(d-nn*min(0,d.dot(nn))).normalized()
            pts.append(np.array(p)); d=(d+Vector((0,0,-1))*grav+j*(.3+k/seg)).normalized(); p=p+d*st
        rr=r*(.65+.7*rng.random()); it.append((pts,lambda q,rr=rr:rr*(1-.72*q**2)))
    return s.tubes(it,mat,w,n,flat=flat,us=us,flex=flex or 0)
