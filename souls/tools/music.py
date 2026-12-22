"""Музыка: лады мияко-буси, инсэн и ё, свои мелодии. venv/bin/python music.py [имя…] -> game/snd/mus_*.ogg
Петля пишется по кругу: хвосты струн и эхо заворачиваются в начало, шва нет."""
import sys; from syn import *; import syn
MI=(0,1,5,7,8); IN=(0,1,5,7,10); YO=(0,2,5,7,9); HI=(0,2,3,7,8)
def f(root,sc,d): o,i=divmod(d,len(sc)); return root*2**(o+sc[i]/12)
class Tr:
    def __init__(s,d,rt=2.6,wet=.32): s.d=d; s.n=int(d*SR); s.y=np.zeros((s.n,2)); s.w=np.zeros((s.n,2)); s.rt=rt; s.wet=wet
    def add(s,x,t,g=1.,p=0.,send=1.): # панорама и посыл в эхо
        i=(int(t*SR)+np.arange(len(x)))%s.n; L,Q=np.cos((p+1)*np.pi/4),np.sin((p+1)*np.pi/4)
        for c,k in((0,L),(1,Q)): np.add.at(s.y[:,c],i,x*g*k); np.add.at(s.w[:,c],i,x*g*k*send)
    def out(s,name,peak=.80,q=.42,end=False):
        for c in(0,1): # круговая свёртка с комнатой
            h=ns(s.rt*1.3)*np.exp(-T(s.rt*1.3)*6.9/s.rt); h=lp(h,3800); h/=np.sqrt((h**2).sum()); H=np.zeros(s.n); k=min(s.n,len(h)); H[:k]=h[:k]; s.y[:,c]+=np.fft.irfft(np.fft.rfft(s.w[:,c])*np.fft.rfft(H),s.n)*s.wet
        y=s.y-s.y.mean(0); r=np.sqrt((y**2).mean()); y=np.tanh(y/(r*4.6)); save('mus_'+name,y,peak,q,fade=0); return y
# мелодия Судзу: колыбельная, возвращается в меню, у колокола и в финалах (ступень, доли)
LULL=[(5,1.5),(6,.5),(5,1),(3,1),(2,1),(3,.5),(2,.5),(1,2), (0,1.5),(1,.5),(2,1),(3,1),(2,1),(1,.5),(2,.5),(0,2), (5,1.5),(7,.5),(6,1),(5,1),(3,1),(5,.5),(3,.5),(2,2), (1,1),(2,1),(3,.5),(2,.5),(1,1),(0,4)]
rr=lambda a,b:syn.R.uniform(a,b)
def tune(t,M,root,sc,t0,beat,ins,g=.5,p=0,hum=.02,oct_=0):
    x=t0
    for d,l in M: t.add(ins(f(root,sc,d+oct_*len(sc)),l*beat),x+rr(-hum,hum),g*rr(.85,1.05),p); x+=l*beat
    return x
FL=lambda q,l:flute(q,l*1.05+.15,.5,rr(-1.6,-.3),.34); KO=lambda q,l:koto(q,min(4,l+1.8)); BI=lambda q,l:biwa(q,min(3,l+1.4)); SH=lambda q,l:shami(q,min(1.6,l+.8))
def drone(t,fs,g=.10,cut=420,n=3,form=None): # тянущийся низ
    L=t.d/n
    for k in range(n): t.add(pad(fs,L*1.5,cut,L*.42,4,form),k*L,g*rr(.85,1.1),rr(-.3,.3))
def sparse(t,ins,root,sc,rng,n,g,seedm=0,span=.4,p=.4): # редкие ноты с дыханием: блуждание по ладу
    d=(rng[0]+rng[1])//2; x=rr(0,2)
    while x<t.d-1:
        k=syn.R.integers(2,6)
        for _ in range(k): d=int(np.clip(d+syn.R.choice([-2,-1,-1,1,1,2]),*rng)); t.add(ins(f(root,sc,d),rr(1,2)),x,g*rr(.6,1.),rr(-p,p)); x+=syn.R.choice([span,span*2,span*3])
        x+=t.d/n*rr(.6,1.3)
def drums(t,beat,pat,ins,g,p=0,hum=.006): # строка: x громко, o тише, . пусто; длина строки — шестнадцатые
    n=int(round(t.d/(beat/4)))
    for i in range(n):
        c=pat[i%len(pat)]
        if c!='.': t.add(ins(),i*beat/4+rr(0,hum),g*(1. if c=='x' else .5)*rr(.85,1.08),p,.55)
OD=lambda:taiko(rr(42,45),2.,.55,.55); CH=lambda:taiko(rr(70,76),1.1,.6,.28); SHI=lambda:taiko(rr(185,200),.35,.9,.06); RI=lambda:rim(); CL=lambda:clap()
def swell(t,at,L,fs,g,form=AH,cut=1800): t.add(pad(fs,L,cut,L*.45,4,form),at,g)
D3,A2,E3,G3=146.83,110.,164.81,196.
def menu():
    t=Tr(76,3.4,.42); drone(t,(D3/2,D3/2*1.5),.085,360); tune(t,LULL,D3*2,MI,4,1.0,FL,.17,-.15); tune(t,[(q,l) for q,l in LULL[:15]],D3,MI,40,1.0,KO,.24,.3)
    for k in range(10): t.add(koto(f(D3,MI,(0,2,3,1,0)[k%5]),4),2+k*7.4,.16,.35)
    t.add(bell(D3/2,14,.4),0,.34); t.add(bell(D3/2,14,.4),38,.28); swell(t,54,18,(D3,D3*1.5),.07,OO); return t
def intro():
    t=Tr(64,3.6,.45); drone(t,(D3/2,),.10,300,2); t.add(bell(73.4,15,.6,.5),.5,.6); t.add(bell(73.4,15,.5,.5),16,.35); t.add(taiko(40,2.4,.3,.7),9,.35); sparse(t,BI,D3/2,MI,(3,9),5,.24,span=.55); tune(t,LULL[:8],D3*2,MI,26,1.15,FL,.17); swell(t,36,20,(D3,D3*1.06,D3*1.5),.06,OO); return t
def z1(): # кладбище: редкая струна, сова-флейта
    t=Tr(84,3.2,.42); drone(t,(D3/2,D3/2*1.498),.075,330); sparse(t,KO,D3,MI,(0,9),9,.19,span=.6); sparse(t,FL,D3*2,MI,(-2,4),4,.085,span=.9); t.add(taiko(44,2.2,.25,.6),12,.24); t.add(taiko(44,2.2,.25,.6),55,.22); return t
def z2(): # тысяча врат: шаг за шагом вверх
    t=Tr(80,2.8,.36); b=1.; drone(t,(E3/2,E3/2*1.5),.075,360)
    for i in range(80): 
        if i%8 in(0,3,6): t.add(bass(f(E3/2,IN,(0,0,2,1)[i//8%4]),2.6),i*b,.26,-.1)
        if i%2==1 or i%8==4: t.add(koto(f(E3,IN,(2,3,5,3,2,6,5,3)[(i+i//16)%8]),2.6),i*b+rr(0,.02),.13*rr(.7,1.1),.35)
    drums(t,b,'x...........o...................',CH,.13); sparse(t,FL,E3*2,IN,(-1,5),5,.10,span=1.); return t
def z3(): # деревня без фонарей: вода, хор без слов
    t=Tr(84,4.,.5); drone(t,(G3/2*.5,G3/2*.75),.085,300); sparse(t,KO,G3,HI,(0,8),7,.15,span=.75)
    for k,at in enumerate((6,27,48,66)): swell(t,at,15,(G3*(1,1.0595,.8909,1)[k],G3*1.5),.065,OO)
    for k in range(9): t.add(kane(rr(1500,1560),2.6),4+k*9.1,.018,rr(-.6,.6))
    sparse(t,FL,G3*2,HI,(-3,2),4,.075,span=1.1); return t
def z4(): # храм под снегом: голоса и низкий барабан
    t=Tr(88,4.6,.52); drone(t,(A2/2,A2/2*1.5,A2),.075,340)
    for k in range(4): swell(t,4+k*21,19,(A2*(1,1.122,1.0595,.8909)[k],A2*1.5),.085,AH if k%2 else OO)
    for k in range(6): t.add(taiko(40,2.6,.25,.75),3+k*14.6,.30); t.add(bell(110,9,.35),10+k*14.6,.10,.3)
    sparse(t,BI,A2,IN,(0,8),6,.17,span=.8); return t
def z5(): # вершина: почти тишина
    t=Tr(64,5.,.55); drone(t,(D3/2,D3/2*1.498),.075,260,2); tune(t,LULL[:16],D3*2,MI,8,1.5,FL,.10); t.add(bell(73.4,15,.3),0,.22); t.add(koto(D3,5),44,.12,.3); t.add(koto(D3*1.0595,5),48,.10,.3); return t
def guard(): # страж: тяжёлый шаг, бива
    b=60/104; t=Tr(b*4*32,1.5,.22); drums(t,b,'x.....x...x.....x.....x.x.x...o.',OD,.52); drums(t,b,'....x.......x.......x.....x.x.xx',CH,.27,.2); drums(t,b,'o.o.x.o.o.o.x.ooo.o.x.o.oxo.x.oo',SHI,.10,-.3); drums(t,b,'........................x.......',CL,.13,.4)
    R_=[(0,.5),(0,.5),(1,.5),(0,.5),(3,1),(2,.5),(1,.5), (0,.5),(0,.5),(1,.5),(3,.5),(4,1),(3,1)]
    for k in range(16): tune(t,R_,A2 if k%8<6 else A2*1.0595,MI,k*8*b,b,BI,.27,.15,.004)
    for k in range(4,16,2): tune(t,[(5,2),(6,1),(5,1),(3,2),(2,2)] if k%4==0 else [(3,2),(2,1),(1,1),(0,4)],A2*2,MI,k*8*b,b,FL,.20,-.2,.01)
    drone(t,(A2/2,A2/2*1.5),.10,500,4)
    for k in(8,12): swell(t,k*8*b,16*b,(A2,A2*1.5,A2*1.0595),.09)
    return t
def bride(): # невеста: вальс на воде, колокольчики
    b=60/84; t=Tr(b*3*40,3.,.38); drone(t,(D3/2,D3*.5*1.5),.08,380)
    for i in range(40):
        c=(0,0,3,3,1,1,0,0)[i%8]; t.add(bass(f(D3/2,MI,c),2.4),i*3*b,.30); [t.add(koto(f(D3,MI,c+j),2.4),(i*3+k)*b,.15,.35) for k,j in((1,2),(2,4))]
        if i%2==0: t.add(kane(2350,2.2),i*3*b,.020,-.5)
    for k in range(5): tune(t,[(5,3),(6,2),(5,1),(3,3),(2,3),(3,2),(5,1),(6,3),(5,6)] if k%2==0 else [(7,3),(6,2),(5,1),(6,3),(3,3),(2,2),(1,1),(0,9)],D3*2,MI,(k*24)*b,b,FL,.17,-.2,.02)
    drums(t,b*3/4,'x.......o...x...',lambda:taiko(46,1.6,.35,.5),.24); [swell(t,k*24*b,24*b,(D3,D3*1.5,D3*1.0595),.07,AH) for k in(1,3)]; return t
def bride2():
    b=60/126; t=Tr(b*3*48,2.4,.32); drone(t,(D3/2,D3*.5*1.0595),.09,520,4); drums(t,b*3/4,'x.....x.o...x.o.',OD,.42); drums(t,b*3/4,'..x.x...x.x...xx',SHI,.12,.3)
    for i in range(48):
        c=(0,0,1,1,3,3,1,0)[i%8]
        for k in range(6): t.add(shami(f(D3,MI,c+(0,2,4,2,5,2)[k]),.8),(i*3+k*.5)*b,.15*(1.3 if k==0 else .8),.3)
    for k in range(6): swell(t,k*24*b,22*b,(D3*2*(1,1.0595,1.335,1.0595,1,.944)[k],D3*(1,1.0595,1.335,1.0595,1,.944)[k]*1.5),.12,AH,2600); tune(t,[(10,6),(9,3),(8,3),(6,6),(5,6)],D3,MI,k*24*b,b,FL,.15,-.25)
    return t
def last(): # тот, кто остался: тема Судзу, разбитая на удары
    b=60/112; t=Tr(b*4*36,1.9,.28); drums(t,b,'x...o...x.......x...o.x.x...o.x.',OD,.46); drums(t,b,'....x..x....x.x.....x..x..x.x...',CH,.26,-.2); drums(t,b,'x.ooo.o.x.ooo.oox.ooo.o.x.o.xoxo',SHI,.085,.35); drums(t,b,'............x...................',CL,.12,.5); drone(t,(D3/2,D3/2*1.5),.10,520,4)
    for k in range(18): tune(t,[(0,.5),(2,.5),(3,.5),(2,.5),(0,.5),(1,.5),(2,1),(3,.5),(5,.5),(3,.5),(2,.5),(1,1),(0,1)] if k%4<3 else [(5,.5),(3,.5),(5,.5),(6,.5),(5,1),(3,1),(2,.5),(1,.5),(2,.5),(1,.5),(0,2)],D3,MI,k*8*b,b,SH,.20,.25,.004)
    x=16*b; 
    for r in range(2): x=tune(t,LULL,D3*2,MI,x,b*1.35,FL,.21,-.15,.01)+4*b
    [swell(t,k*32*b,30*b,(D3,D3*1.5),.09) for k in(1,3)]; return t
def last2(): # вторая ступень: та же колыбельная хором
    b=60/132; t=Tr(b*4*40,2.2,.32); drums(t,b,'x..x..x.x..x..x.x..x..x.x.x.x.xx',OD,.46); drums(t,b,'x.xxo.x.x.xxo.xo',SHI,.12,.35); drums(t,b,'....x.......x...',CH,.32,-.2); drone(t,(D3/2,D3/2*1.5,D3),.11,620,4)
    for k in range(40): tune(t,[(0,.5),(3,.5),(2,.5),(3,.5),(5,.5),(3,.5),(2,.5),(1,.5)],D3*(1,1,1.0595,1)[k//2%4],MI,k*4*b,b,SH,.19,.3,.003)
    x=8*b
    for d,l in LULL+LULL[:16]: q=f(D3*2,MI,d); L=l*b*2; t.add(pad((q,q/2),L+.5,2400,min(.25,L*.3),4,AH),x,.21); t.add(FL(q,L),x,.12,-.2); x+=L
    return t
def choice():
    t=Tr(48,5.,.55); drone(t,(D3/2,),.09,240,2); t.add(bell(73.4,15,.3),0,.25); tune(t,LULL[:8],D3*2,MI,10,1.7,KO,.15,.2); sparse(t,FL,D3*2,MI,(0,4),2,.07,span=1.2); return t
def end_bell(): # рассвет: лад светлеет
    t=Tr(96,3.8,.45); drone(t,(D3/2,D3/2*1.5,D3),.085,520); M=[(5,1.5),(6,.5),(5,1),(3,1),(2,1),(3,.5),(2,.5),(1,2),(2,1.5),(3,.5),(5,1),(6,1),(5,1),(3,.5),(2,.5),(0,2)]; x=10
    for r in range(3): x=tune(t,M,D3*2,YO,x,1.3,FL,.17,-.15) if r%2==0 else tune(t,M,D3*2,YO,x,1.3,KO,.24,.2)
    for k in range(8): swell(t,k*12,16,[(D3,D3*1.5,D3*2),(G3/2*1.,G3,D3*1.5*1.),(A2,A2*1.5,A2*2),(D3,D3*1.5,D3*1.6818*1.)][k%4],.09,AH,2200); t.add(bass(f(D3/2,YO,(0,2,3,0)[k%4]),5),k*12+.1,.3)
    [t.add(bell(73.4,15,.6),k*24,.32) for k in range(4)]; [t.add(koto(f(D3,YO,(0,2,3,5,7,5,3,2)[i%8]),3),i*1.3,.10,.4) for i in range(73)]; return t
def end_sit(): # тишина: колыбельная медленно, одна струна
    t=Tr(92,4.6,.5); drone(t,(D3/2,D3/2*1.498),.075,300); tune(t,LULL,D3*2,MI,6,1.75,KO,.24,.1); tune(t,LULL[:8],D3*2,MI,72,1.6,FL,.10,-.2); [t.add(bass(f(D3/2,MI,(0,2,3,1,0,2)[k%6]),5),6+k*7,.24) for k in range(12)]; swell(t,40,22,(D3,D3*1.5),.055,OO); return t
def credits():
    t=Tr(100,3.4,.42); drone(t,(D3/2,D3/2*1.5),.085,420); x=tune(t,LULL,D3*2,MI,3,1.1,KO,.25,.2); tune(t,LULL,D3*2,MI,x+2,1.1,FL,.18,-.15)
    for i in range(88): 
        if i%4==0: t.add(bass(f(D3/2,MI,(0,2,3,1)[i//8%4]),4),3+i*1.1,.26)
        elif i>40 or i%4==2: t.add(koto(f(D3,MI,(2,3,5,3)[i%4]+(i//16%2)),3),3+i*1.1,.10,.4)
    [t.add(taiko(44,2.2,.3,.6),3+k*8.8,.2) for k in range(5,11)]; swell(t,60,30,(D3,D3*1.5),.07,AH); return t
A={k:globals()[k] for k in('menu','intro','z1','z2','z3','z4','z5','guard','bride','bride2','last','last2','choice','end_bell','end_sit','credits')}
if __name__=='__main__':
    for i,(k,g) in enumerate(A.items()):
        if len(sys.argv)>1 and k not in sys.argv[1:]: continue
        seed(500+i); y=g().out(k); r=np.sqrt((y**2).mean()); m=np.abs(y).reshape(-1)[:len(y)//SR*SR*2].reshape(-1,SR).max(1); print(k,'%.0f c'%(len(y)/SR),'rms %.3f'%r,'тише всего %.3f'%m.min(),'шов %.4f'%np.abs(y[0]-y[-1]).max())
