"""Безымянный. venv/bin/python hero.py <out.glb> [fast]"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from parts import *
def hero(out,fast=False):
    s=Char('Hero',dict(sho=.88,uarm=.88)); N=s.N; hp,chz,shz,hz,kz=zz(s); wz=hp+.075; ds=.6 if fast else 1
    for k in 'lr': foot(s,k); shin(s,k,top=kz-.03)
    hakama(s,'hakama',r=.150,puff=.075); torso(s); collar(s); body=s.collider()
    for k in 'lr': kote(s,k); hand(s,k); sleeve(s,k,'kimono',r1=.104,seed=2)
    cuirass(s,rows=6,nl=22,every=2)
    # нижняя пола: ткань под пластинами, рваный край
    robe(s,'kimono',kz+.10,.235,r0=.150,res=(18,60),rag=.55,seed=4,name='pola',n=2,nc=6,legs=.7,kind='sleeve',amp=.8,ztop=.075)
    tassets(s,P7,rows=5,step=.053,h=.066,rx=.186,ry=.156,fl=.024); sode(s,'l')
    belt(s)
    n=s.chain('bell','hips',[A(-.115,-.150,wz),A(-.118,-.215,wz-.13)],kind='cord')[0]; bc=A(-.118,-.215,wz-.125); s.tube([A(-.110,-.140,wz+.01),A(-.114,-.190,wz-.04),bc+A(0,0,.024)],.004,'cord',{n:1},6,us=5)
    s.add(grid(np.array([ring((0,0,0),.025*math.sin(q),.025*math.sin(q),20,z=.025*math.cos(q)) for q in np.linspace(.06,PI-.06,13)])[::-1]+bc,True,True),'gold',{n:1}); s.tube([bc+A(math.cos(q)*.0258,math.sin(q)*.0258,-.004) for q in np.linspace(0,TAU,20)],.0022,'edge',{n:1},5); s.tube([bc+A(q,-.002,-.0235+.4*q*q/.026) for q in(-.018,0,.018)],.0028,'dark',{n:1},5)
    saya0,saya1=A(.158,-.225,wz+.045),A(.250,.545,wz-.225); q=np.linspace(0,1,20); sa=saya0+(saya1-saya0)*q[:,None]+np.stack([0*q,0*q,.055*np.sin(q*PI)],-1); np0=len(s.parts)
    s.tube(sa,lambda q:.0195-.0035*q,'saya','hips',14,flat=.72,us=2)
    for i in(0,1,6,19): dl=sa[1]-sa[0]; s.tube([sa[i]-dl*.10,sa[i]+dl*.12],.0225,'gold','hips',14,flat=.76,us=3)
    s.tube([sa[5]+A(math.cos(q)*.030,.012*math.sin(q*2),math.sin(q)*.030) for q in np.linspace(0,TAU*2.5,40)],.0048,'cord','hips',6,us=6); sayac=merge(s.parts[np0:])
    w0,w1=A(.115,-.265,wz+.075),A(.165,.12,wz-.02); wk=np.stack([lerp(w0,w1,q) for q in np.linspace(0,1,9)]); s.tube(wk[3:],.0165,'saya','hips',12,flat=.7,us=2); s.tube(wk[:4],.0135,'tsuka','hips',10,flat=.75,us=4); s.tube([wk[3]-(wk[1]-wk[0])*.05,wk[3]+(wk[1]-wk[0])*.07],.028,'gold','hips',16,us=3)
    hc=skull(s); mask(s,face_hero,hole_hero,res=(76,64) if fast else (96,80)); kasa(s,tilt=.02,zo=.136,frays=380*ds); hair(s,hc,int(230*ds),(-.25,PI+.25),(.24,.50),front=(int(56*ds),(.78,1.08),(.16,.34)),r=.0044,seg=7)
    # плащ раздвинут ножнами заранее: слева сзади он лежит поверх них
    cloak(s,None,L=1.12,holes=(.55,.60,.88),res=(34,76),r=(.115,.195,.275,.350,.42))
    outer=s.collider(parts=[p for p in s.parts if p.mat in('kimono','lacquer','cloak') and p.P[:,2].mean()>hp]); mino(s,outer,n=int(1050*ds),r=.0054)
    neckscarf(s); scarf_tail(s,'scarfa',(.075,.095,hz-.055),1.30,.185,0,direc=(.78,.50),drop=.22); scarf_tail(s,'scarfb',(.045,.105,hz-.065),.95,.135,1,n=5,direc=(.62,.66),drop=.40)
    s.extra=dict(skirt=[.31,-.20]); s.finish(out,rays=14 if fast else 24); return s
if __name__=='__main__': hero(sys.argv[1],'fast' in sys.argv)
