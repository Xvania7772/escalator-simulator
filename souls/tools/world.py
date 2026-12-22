"""Гора: рельеф, проходимость, раскраска, расстановка. -> game/data/{height,sdf}.bin, splat.png, world.json, inst.bin. venv/bin/python world.py
Координаты: x вправо, y вперёд (к вершине), h вверх. В Godot: (x, h, -y)."""
import numpy as np, json, os, math, sys
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as gf, map_coordinates
from PIL import Image
T=os.path.dirname(os.path.abspath(__file__)); D=T+'/../game/data/'; TAU=math.tau; PI=math.pi; rng=np.random.default_rng(7)
KIT=json.load(open(T+'/out/kit.json'))
X0,Y0,NX,NY,S=-100,-44,424,1216,.5
def ss(a,b,x): t=np.clip((np.asarray(x,float)-a)/(b-a),0,1); return t*t*(3-2*t)
def lerp(a,b,t): return a+(b-a)*t
gx=X0+np.arange(NX)*S; gy=Y0+np.arange(NY)*S; GX,GY=np.meshgrid(gx,gy) # [строка y][столбец x]
_p=np.random.default_rng(3).random((256,256))
def noise(x,y,s=0):
    x=np.asarray(x,float)+s*17.3; y=np.asarray(y,float)+s*5.1; i=np.floor(x).astype(int); j=np.floor(y).astype(int); f=x-i; g=y-j; f=f*f*(3-2*f); g=g*g*(3-2*g); q=lambda a,b:_p[a%256,b%256]
    return (q(i,j)*(1-f)+q(i+1,j)*f)*(1-g)+(q(i,j+1)*(1-f)+q(i+1,j+1)*f)*g
def fbm(x,y,s=0): return noise(x,y,s)*.53+noise(x*2.1,y*2.1,s+1)*.27+noise(x*4.3,y*4.3,s+2)*.13+noise(x*9,y*9,s+3)*.07
def curve(P,step=.25):
    P=np.array(P,float); Q=np.vstack([2*P[0]-P[1],P,2*P[-1]-P[-2]]); o=[]
    for i in range(1,len(Q)-2):
        a,b,c,d=Q[i-1:i+3]; n=max(2,int(np.linalg.norm(c[:2]-b[:2])/step))
        for t in np.arange(n)/n: v=.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3); v[2]=lerp(b[2],c[2],t*t*(3-2*t)*.35+t*.65); o.append(v)
    o.append(P[-1]); o=np.array(o); return o
# ---------- тропы: точки, полуширина, вид покрытия
PATHS={
 'z1a':dict(p=[(0,-8,0),(0,0,0),(3,16,.5),(-5,34,1.5),(-8,50,3),(-2,58,3.6),(10,64,4)],w=2.4,k='dirt'),
 'z1b':dict(p=[(10,64,4),(22,68,4.6),(31,70.5,5.4),(35,78,6.2)],w=2.4,k='steps'),
 'z2a':dict(p=[(35,78,6.2),(39,88,8.8),(43,98,11.6),(46,106,13.6),(46.5,111,14)],w=2.15,k='steps',torii=1),
 'z2b':dict(p=[(46.5,111,14),(37,118,15.6),(22,120,17),(10,114,18.3),(2,107,19),(-11,101,20)],w=2.15,k='steps',torii=1),
 'z2s':dict(p=[(46.5,111,14),(55,116,13.6),(63,119,13)],w=1.5,k='dirt'),
 'z2c':dict(p=[(-11,101,20),(-19,110,22),(-20,124,25),(-15,137,29),(-8,146,31)],w=2.15,k='steps',torii=1),
 'z2d':dict(p=[(-8,146,31),(0,153,33),(6,161,35),(8,170,35)],w=2.4,k='steps'),
 'scA':dict(p=[(-14,97,20),(-18,88,16.8),(-18,76,11.5),(-15,65,6),(-11,57,3.3)],w=1.7,k='steps'),
 'z3a':dict(p=[(8,178,35),(8,190,34.6),(6,204,32.6),(4,216,30.6),(0,227,29.9)],w=2.4,k='steps'),
 'z4a':dict(p=[(0,322,29.9),(0,328,30.2),(8,336,33.5),(17,346,37.5),(16,358,42),(8,370,46.5),(-6,380,51),(-14,390,55.5),(-11,400,59.5),(-6,408,62.5),(-6,414,63)],w=2.2,k='steps'),
 'z4b':dict(p=[(4,432,63),(12,438,65),(15,447,68.5),(9,457,72.5),(1,464,76),(0,472,79.5),(0,480,83),(0,486,84)],w=2.4,k='steps'),
}
AREAS=[ # x,y,r,h,имя
 (0,-3,6.5,0,'start'),(-10,55,6.8,3.2,'b1'),(10,64,14,4,'graves'),(46.5,111.5,5.5,14,'fork'),(64,119,5.5,13,'sec2'),(-12,100,6.5,20,'terrace'),(-9,146,7,31,'b2'),(8,171,13.5,35,'gate'),
 (-6,424,15.5,63,'court'),(0,500,21,84,'summit')]
RECT=[(-32,34,227,270,29.25,'vil'),(-24,34,281,291,29.25,'vilN')]; ARENA3=(0,308.5,16.5,29.0)
WATER=29.55
for p in PATHS.values(): p['c']=curve(p['p'])
C=np.concatenate([np.c_[p['c'],np.full(len(p['c']),p['w'])] for p in PATHS.values()])
# расстояние до края проходимой области
def dist_field():
    d=np.full(GX.shape,1e9); t=cKDTree(C[:,:2]); k=6; q,i=t.query(np.c_[GX.ravel(),GY.ravel()],k=k); w=C[i,3]; d=(q-w).min(1).reshape(GX.shape)+.45*(noise(GX*.35,GY*.35,4)-.5)
    for x,y,r,h,n in AREAS: d=np.minimum(d,np.hypot(GX-x,GY-y)-r+(1.1*(noise(GX*.22,GY*.22,9)-.5) if n not in('summit','gate') else 0))
    for a,b,c,e,h,n in RECT: qx=np.maximum(a-GX,GX-b); qy=np.maximum(c-GY,GY-e); d=np.minimum(d,np.where((qx>0)&(qy>0),np.hypot(qx,qy),np.maximum(qx,qy))+(5.*(noise(GX*.11,GY*.11,2)-.35)*(n=='vil')+1.6*noise(GX*.4,GY*.4,2))*ss(-3,-8,qy))
    d=np.minimum(d,np.hypot(GX-ARENA3[0],GY-ARENA3[1])-ARENA3[2]); 
    # проход к арене и мосты
    for a,b,c,e in((-2.6,2.6,289,296),(22.6,25.4,268,283),(-9.9,-7.7,268,283)): d=np.minimum(d,np.maximum(np.maximum(a-GX,GX-b),np.maximum(c-GY,GY-e)))
    return d
d=dist_field()
# опорная высота: взвешенные ближайшие точки троп и площадок
pts=[C[::2,:3]]
for x,y,r,h,n in AREAS:
    for rr in np.arange(0,r+.1,1.5):
        m=max(1,int(TAU*rr/1.5)); a=np.arange(m)/m*TAU; pts.append(np.c_[x+np.cos(a)*rr,y+np.sin(a)*rr,np.full(m,h)])
for a,b,c,e,h,n in RECT: qx,qy=np.meshgrid(np.arange(a,b,2.),np.arange(c,e,2.)); pts.append(np.c_[qx.ravel(),qy.ravel(),np.full(qx.size,h)])
for rr in np.arange(0,ARENA3[2],1.5): m=max(1,int(TAU*rr/1.5)); a=np.arange(m)/m*TAU; pts.append(np.c_[ARENA3[0]+np.cos(a)*rr,ARENA3[1]+np.sin(a)*rr,np.full(m,ARENA3[3])])
B=np.concatenate(pts)
def base(x,y,k=20,e=3.): t=base.t; q,i=t.query(np.c_[np.ravel(x),np.ravel(y)],k=k); w=1/(q+.35)**e; return ((B[i,2]*w).sum(1)/w.sum(1)).reshape(np.shape(x))
base.t=cKDTree(B[:,:2]); near=base(GX,GY); 
# дальше от тропы — общий конус горы
far=np.interp(GY,[-44,0,60,110,170,230,300,340,420,500,560],[-4,2,8,22,36,38,40,48,72,92,60]); far=gf(far,8); w=ss(2,34,d); H=lerp(near,far+0*GX,w*.85)
out=np.maximum(d,0); H+=ss(0,2.2,d)*(.95+.9*noise(GX*.13,GY*.13,1)) # вал у края тропы
H+=ss(3,30,d)*((fbm(GX*.045,GY*.045,5)-.42)*15)+ss(0,6,d)*(fbm(GX*.16,GY*.16,6)-.45)*2.4+ss(.5,3,d)*(fbm(GX*.6,GY*.6,7)-.5)*.5
H+=ss(26,75,np.abs(GX-8)-24)*(11+9*fbm(GX*.05,GY*.05,8)) # борта долины
CL=[(-27,101,9,16,16),(58,99,10,14,14),(27,128,9,8,10),(-32,128,9,20,16),(24,171,9,20,16),(-10,172,8,18,14),(33,352,13,26,20),(-30,384,13,24,20),(-28,424,11,30,20),(20,424,10,20,18),(30,447,12,26,20),(-15,466,13,30,20)] # обрывы: x,y,r,глубина,спад
for x,y,r,dp,fa in CL: q=np.hypot(GX-x,GY-y); H-=dp*(1-ss(r*.35,r+fa*.5,q))*ss(.3,5,d)
H=np.where((GY>440)&(d>.5),np.minimum(H,lerp(200,lerp(86.5,79,ss(492,512,GY))+3*fbm(GX*.09,GY*.09,12),ss(452,478,GY))),H) # у вершины борта долины опускаются: кругом только небо
q=np.hypot(GX,GY-500); rim=ss(21,24,q); H=np.where(GY>455,H-ss(20.9,22.5,q)*(9+ss(22,29,q)*17+ss(27,44,q)*12)*ss(486,494,GY),H) # вершина обрывается в облака
H-=ss(480,560,GY)*ss(23,60,q)*40
VB=(GX>-60)&(GX<60)&(GY>222)&(GY<330)
# деревня: дно, канал, островки
ISL=[(-12,250,5.4,29.86,'b3'),(-24,238,7.5,29.92,'smith'),(0,226,5,29.9,'in'),(0,292.5,3.6,29.84,'gate3'),(-17,287,3.,29.8,'n1'),(27,262,3.4,29.75,'e1'),(10,236,2.6,29.72,'h0'),(0,325,3.5,29.9,'out')]
ch=(GY>270.6)&(GY<280.6)&(np.abs(GX)<40); nn=ss(323.5,330,GY); H=np.where(VB&(d<0),lerp(np.where(GY>294,29.0,29.25)+.14*(fbm(GX*.2,GY*.2,3)-.5),near,nn),H); chd=ss(0,2.,np.minimum(GY-270.2,281-GY)); H=np.where((np.abs(GX)<46)&(GY>268)&(GY<283),np.minimum(H,lerp(H,27.2,chd*ss(44,34,np.abs(GX)))),H)
for x,y,r,h,n in ISL: q=np.hypot(GX-x,GY-y)+.8*(noise(GX*.5,GY*.5,8)-.5); H=np.maximum(H,np.where(q<r+4,h-ss(r-.6,r+2.6,q)*1.1,-99))
H=np.where(VB&(d>0),np.maximum(H,lerp(29.0,near,nn)+ss(0,3,d)*1.6),H)
H=gf(H,.8); H=np.where(VB&(d<4),H,lerp(H,gf(H,5),ss(3,14,d))) # без резких складок вдали от тропы
hz=ss(-.2,-1.2,d) # внутри тропы держим ровную опорную высоту
Hn=lerp(H,near+.035*(fbm(GX*1.3,GY*1.3,2)-.5),hz); H=np.where(VB,lerp(H,Hn,nn),Hn) # выход с арены невесты плавно переходит в подъём
def _bil(M,x,y):
    if np.ndim(x)==0 and np.ndim(y)==0:
        u=min(max((x-X0)/S,0),NX-1.001); v=min(max((y-Y0)/S,0),NY-1.001); i=int(v); j=int(u); u-=j; v-=i; return float((M[i,j]*(1-u)+M[i,j+1]*u)*(1-v)+(M[i+1,j]*(1-u)+M[i+1,j+1]*u)*v)
    x,y=np.broadcast_arrays(np.asarray(x,float),np.asarray(y,float)); return map_coordinates(M,[(y-Y0)/S,(x-X0)/S],order=1,mode='nearest')
def ht(x,y): return _bil(H,x,y)
def df(x,y): return _bil(d,x,y)
# ---------- расстановка
class Grid(list):
    def __init__(s): s.g={}
    def append(s,b):
        r=b[2] if len(b)==3 else math.hypot(b[2],b[3])
        for i in range(int((b[0]-r-3)//6),int((b[0]+r+3)//6)+1):
            for j in range(int((b[1]-r-3)//6),int((b[1]+r+3)//6)+1): s.g.setdefault((i,j),[]).append(b)
KN=[];INS=[];OBJ=[];LAMP=[];COL=[];BLOCK=Grid()
def kid(n):
    if n not in KN: KN.append(n)
    return KN.index(n)
def put(n,x,y,yaw=0,s=1.,z=None,tx=0,ty=0,dz=0,sc=None,col=True,seed=None):
    z=float(ht(x,y)) if z is None else z; sc=sc or (s,s,s); INS.append([kid(n),x,y,z+dz,yaw,tx,ty,sc[0],sc[1],sc[2],rng.random() if seed is None else seed,0]); 
    if col and n in KIT:
        for c in KIT[n]['col']:
            ca,sa=math.cos(yaw),math.sin(yaw); px,py=c[1]*sc[0],c[2]*sc[1]; wx,wy=x+px*ca-py*sa,y+px*sa+py*ca
            if c[0]=='c': COL.append(['c',wx,wy,z+dz,c[3]*sc[0],c[4]*sc[2]]); BLOCK.append((wx,wy,c[3]*sc[0]))
            else: COL.append(['b',wx,wy,z+dz+c[3]*sc[2],c[4]*sc[0],c[5]*sc[1],c[6]*sc[2],yaw+c[7]]); BLOCK.append((wx,wy,c[4]*sc[0]/2,c[5]*sc[1]/2,yaw+c[7]))
    return z+dz
def lamp(x,y,z,e=1.,r=7.,c='fire',flick=1,fog=1.): LAMP.append(dict(p=[x,y,z],e=e,r=r,c=c,f=flick,fog=fog))
def lantern(x,y,yaw=0,lit=1,k=None,e=1.):
    z=put(k or ('lantern%d'%rng.integers(2)),x,y,yaw,rng.uniform(.93,1.06),tx=rng.normal()*.03,ty=rng.normal()*.03)
    if lit: lamp(x+.46*math.sin(yaw),y-.46*math.cos(yaw),z+1.18,e) # чуть впереди чаши: иначе свет не попадает на сам камень
    else: INS[-1][-1]=1 # погашен
def free(x,y,r):
    for b in BLOCK.g.get((int(x//6),int(y//6)),()):
        if len(b)==3:
            if math.hypot(x-b[0],y-b[1])<r+b[2]: return False
        else:
            dx,dy=x-b[0],y-b[1]; c,s=math.cos(-b[4]),math.sin(-b[4]); u,v=dx*c-dy*s,dx*s+dy*c
            if abs(u)<b[2]+r and abs(v)<b[3]+r: return False
    return True
def tang(c,i): a=c[max(0,i-3)];b=c[min(len(c)-1,i+3)]; return math.atan2(b[1]-a[1],b[0]-a[0])
AR=[(x,y,r) for x,y,r,h,n in AREAS]
def in_area(x,y,m=0): return any(math.hypot(x-a,y-b)<r+m for a,b,r in AR)
def put_slab(x,y,z,yaw,wx,wy,t=.24,tilt=.012): put('slab%d'%rng.integers(4),x,y,yaw,z=z,tx=rng.normal()*tilt,ty=rng.normal()*tilt,sc=(wx,wy,t/.24),col=False)
STEP=.135
for n,p in PATHS.items(): # ступени и мощение
    c=p['c']; L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(c[:,:2],axis=0),axis=1))]); w=p['w']; s=0.
    at=lambda s:np.array([np.interp(s,L,c[:,k]) for k in range(3)]); 
    while s<L[-1]-.2:
        a=at(s); b=at(min(L[-1],s+.5)); sl=(b[2]-a[2])/max(.01,min(.5,L[-1]-s)); i=int(np.searchsorted(L,s)); yaw=tang(c,min(i,len(c)-1))-PI/2; step=abs(sl)>.10 and p['k']=='steps'; dep=float(np.clip(STEP/max(abs(sl),.01),.34,1.1)) if step else rng.uniform(.5,.85)
        q=at(min(L[-1],s+dep/2)); z=max(a[2],at(min(L[-1],s+dep))[2]) if step else q[2]+.03; ca,sa=math.cos(yaw),math.sin(yaw); 
        hw=1.75 if p['k']=='steps' else 1.15; hw=min(hw,w-.35); u=-hw+rng.uniform(-.15,.15)*(not step)
        while u<hw-.12:
            wd=rng.uniform(.42,.95); wd=hw-u if hw-u-wd<.28 else wd; m=u+wd/2; edge=abs(m)>hw-.6; miss=.03 if step else (.10 if p['k']=='steps' else .42)
            if rng.random()>miss*(2.2 if edge else 1): put_slab(q[0]+m*ca,q[1]+m*sa,z+rng.normal()*.008-(.0 if step else .012),yaw+rng.normal()*(.012 if step else .05),wd-.02,dep+(.05 if step else -.035),.24 if step else .22,.010 if step else .022)
            u+=wd
        s+=dep
# площадки, мощёные камнем
def pave(x,y,r,h,hole=0,keep=.93,ringy=False):
    yy=-r
    while yy<r:
        dp=rng.uniform(.55,.95); xx=-r+rng.uniform(0,.4)
        while xx<r:
            wd=rng.uniform(.6,1.25); a,b=xx+wd/2,yy+dp/2; q=math.hypot(a,b)
            if hole<q<r-.4 and rng.random()<keep*(1-ss(r*.72,r,q)*.55): put_slab(x+a,y+b,h+.030+rng.normal()*.010,rng.normal()*.02,wd-.03,dp-.03,.22,.012)
            xx+=wd
        yy+=dp
pave(8,171,12.5,35); pave(-6,424,14.5,63); pave(0,500,20,84); pave(-9,146,4.5,31,keep=.7); pave(-12,100,5.5,20,keep=.75); pave(-10,55,4,3.2,keep=.5); pave(0,-3,3,0,keep=.35)
exec(open(T+'/dress.py').read())
# ---------- запись
nx_,ny_=np.gradient(H,S)[1],np.gradient(H,S)[0]; nl=np.sqrt(1+nx_**2+ny_**2); Image.fromarray((np.clip(np.stack([-nx_/nl*.5+.5,ny_/nl*.5+.5,0*nl],-1),0,1)*255).round().astype('u1')).save(D+'nrm.dat','PNG') # нормаль рельефа: x, z
d2=d.copy() # проходимость с учётом твёрдых предметов
Hg=H.astype('<f4'); Hg.tofile(D+'height.bin'); np.clip(-d*16+128,0,255).astype('u1').tofile(D+'sdf.bin') # >128 — можно ходить
path=np.full(d.shape,99.)
t=cKDTree(C[:,:2]); q,i=t.query(np.c_[GX.ravel(),GY.ravel()]); path=(q-C[i,3]).reshape(d.shape)
ar=np.min([np.hypot(GX-x,GY-y)-r for x,y,r in AR],0); path=np.minimum(path,ar+1.5)
R=1-ss(-1.6,.7,path+1.2*(fbm(GX*.5,GY*.5,3)-.5)); ao=np.zeros(d.shape)
for x,y,r in SHADE:
    i0=int((y-Y0)/S); j0=int((x-X0)/S); k=int(r*3/S)+1; a,b=max(0,i0-k),min(NY,i0+k+1); e,f=max(0,j0-k),min(NX,j0+k+1); 
    if a<b and e<f: ao[a:b,e:f]=np.maximum(ao[a:b,e:f],np.exp(-(np.hypot(GX[a:b,e:f]-x,GY[a:b,e:f]-y)/(r*1.15))**2))
cv=np.clip((gf(H,4)-H)*.22,0,.7); G=np.clip(1-ao*.72-cv,0,1); wetp=ss(.52,.68,fbm(GX*.24,GY*.24,11)); red=np.clip(RED,0,1)
im=np.stack([R,G,red,wetp],-1); Image.fromarray((np.clip(im,0,1)*255).astype('u1')).save(D+'splat.dat','PNG')
A=np.array(INS,'<f4'); A.tofile(D+'inst.bin'); 
json.dump(dict(roof=[[round(float(v),3) for v in r] for r in ROOF],x0=X0,y0=Y0,nx=NX,ny=NY,s=S,water=WATER,kinds=KN,n=len(INS),col=[[c[0]]+[round(float(v),3) for v in c[1:]] for c in COL],lamps=[dict(l,p=[round(float(v),3) for v in l['p']]) for l in LAMP],obj=OBJ,paths={k:[[round(float(v),2) for v in q] for q in p['c'][::8]] for k,p in PATHS.items()}),open(D+'world.json','w'),ensure_ascii=False)
cnt=np.bincount(A[:,0].astype(int)); print(len(INS),'предметов;',' '.join('%s:%d'%(KN[i],c) for i,c in enumerate(cnt)),'| тел',len(COL),'ламп',len(LAMP)); 
if '--map' in sys.argv:
    gyy,gxx=np.gradient(H,S); sh=np.clip(.5+.5*(-gxx*.6+gyy*.6)/np.sqrt(1+gxx**2+gyy**2),0,1); m=np.stack([sh*200+R*55,sh*200-red*90,sh*200-(d<0)*60+wetp*20],-1); m[(H<WATER)&VB]=m[(H<WATER)&VB]*.5+np.array([10,40,70]); m=np.clip(m,0,255).astype('u1'); 
    for r in A:
        n=KN[int(r[0])]
        if n.startswith(('slab','grass','fern','peb','leaf','reed','weed')): continue
        i=int((r[2]-Y0)/S); j=int((r[1]-X0)/S); c=(230,40,30) if 'torii' in n else (60,110,50) if n.startswith(('cedar','pine','bamboo')) else (255,120,60) if 'maple' in n else (240,220,120) if 'lantern' in n or n=='polelamp' else (150,150,170); k=0 if n.startswith(('rock','higan')) else 1
        if k<=i<NY-k and k<=j<NX-k: m[i-k:i+k+1,j-k:j+k+1]=c
    im=Image.fromarray(m[::-1]); a=im.crop((0,608,424,1216)); b=im.crop((0,0,424,608)); o=Image.new('RGB',(848,608)); o.paste(a,(0,0)); o.paste(b,(424,0)); o.resize((1696,1216)).save('/tmp/claude-0/map.png')
