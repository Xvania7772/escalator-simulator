"""Звуки игры. venv/bin/python sfx.py [имя…] -> game/snd/*.ogg"""
import sys,subprocess,tempfile; from syn import *; import syn
from scipy.signal import resample_poly
S={}
def snd(n,k=1,**kw):
    def d(f): S[n]=(f,k,kw); return f
    return d
rv=lambda a,b:syn.R.uniform(a,b)
def steel(d,f,b=1.,tau=.35): r=np.array([1,1.41,1.93,2.47,3.11,4.02,5.3,6.6]); r=r*(1+.03*syn.R.normal(size=8)); return mode(d,f*r,tau*np.array([1,.8,.62,.5,.38,.28,.18,.12]),np.array([.7,1,.8,.9,.6,.5,.35,.25])*b,3.)
@snd('swing',4)
def _(i): d=rv(.22,.28); return sweep(d,700,rv(2600,3400),1.3,lambda t:np.sin(t*np.pi)**1.2)*bell_(d,d*.48,d*.20)+.25*sweep(d,300,900)*bell_(d,d*.5,d*.24)
@snd('swing_h',3)
def _(i): d=rv(.38,.46); return sweep(d,260,rv(1300,1700),1.1,lambda t:np.sin(t*np.pi)**1.4)*bell_(d,d*.52,d*.20)+.8*sweep(d,110,420)*bell_(d,d*.55,d*.22)
def step(body,grit,lo,hi,tau,g=.7): return mix((lp(ns(.16),body)*ex(.16,.030,.003),0,1.4),(bp(ns(.22),lo,hi)*ex(.22,tau,.004)*(1+.9*np.repeat(syn.R.random(23),int(.22*SR)//23+1)[:int(.22*SR)]),.006,g),(bp(ns(.12),lo,hi)*ex(.12,tau*.6,.004),rv(.05,.075),g*.5))
@snd('step_stone',4)
def _(i): return step(260,1,1300,4200,.020,.55)+.0
@snd('step_leaf',4)
def _(i): y=step(190,1,2200,7800,.045,.75); return y+mix((bp(ns(.3),3000,9000)*(syn.R.random(int(.3*SR))>.985)*ex(.3,.09,.01)*5,.0,.6))[:len(y)] if len(y)>=int(.3*SR) else mix((y,0,1),(bp(ns(.3)*(syn.R.random(int(.3*SR))>.98),2500,9000)*ex(.3,.09,.01),0,2.2))
def drops(d,n,lo=500,hi=2200,g=1.):
    L=[]
    for k in range(n): f=rv(lo,hi); e=rv(.03,.09); t=T(e); L.append((np.sin(TAU*np.cumsum(f*(1+1.1*t/e))/SR)*np.exp(-t/e*4)*np.minimum(1,t/.002),rv(0,d),g*rv(.2,1)))
    return mix(*L,(np.zeros(int((d+.1)*SR)),0,1))
@snd('step_water',4)
def _(i): return mix((bp(ns(.34),500,3800)*ex(.34,.07,.012),0,1.3),(lp(ns(.2),300)*ex(.2,.04),0,1.2),(drops(.28,9,500,1900),.03,.35))
@snd('step_snow',4)
def _(i): d=.26; e=bell_(d,.07,.05)+.6*bell_(d,.15,.04); return bp(ns(d),900,5200)*e*(.5+1.2*np.repeat(syn.R.random(80),int(d*SR)//80+1)[:int(d*SR)])+.7*lp(ns(d),240)*bell_(d,.06,.04)
@snd('step_wood',4)
def _(i): f=rv(150,190); return mix((mode(.3,(f,f*2.3,f*3.9,f*6.1),(.07,.045,.03,.016),(1,.6,.35,.2)),0,.9),(bp(ns(.1),900,3000)*ex(.1,.014),0,.35))
@snd('land',2)
def _(i): return mix((taiko(70,.4,.9,.09),0,.8),(bp(ns(.35),400,3500)*ex(.35,.06,.004),.01,.7),(bp(ns(.2),1500,6000)*ex(.2,.04,.02),.06,.3))
@snd('dodge',2)
def _(i): d=.42; return sweep(d,300,1500,1.,lambda t:np.sin(t*3.14))*bell_(d,.15,.09)+.7*bp(ns(d),1200,4200)*bell_(d,.24,.07)*.6
@snd('cloth',3)
def _(i): d=.30; return bp(ns(d),700,rv(3500,5200))*(bell_(d,.09,.05)+.6*bell_(d,.17,.05))
@snd('block',3)
def _(i): return room(mix((steel(.9,rv(900,1100),1,.16),0,.45),(mode(.4,(190,410,760),(.07,.05,.03),(1,.8,.5)),0,.8),(hp(ns(.05),2500)*ex(.05,.006),0,.9)),.4,.16)
@snd('parry',3)
def _(i): f=rv(1500,1750); return room(mix((steel(2.2,f,1,.62),0,.6),(steel(1.6,f*1.503,1,.45),.004,.45),(hp(ns(.07),3500)*ex(.07,.010),0,1.3),(mode(.3,(240,520),(.05,.03),(1,.6)),0,.5)),.9,.30,8000)
@snd('guardbreak',2)
def _(i): return room(mix((steel(1.1,520,1,.3),0,.6),(taiko(58,.9,.8,.22),0,1.),(bp(ns(.5),500,5000)*ex(.5,.07),0,.6),(steel(.8,830,1,.2),.05,.35)),.6,.2)
@snd('hurt',3)
def _(i): return mix((bp(ns(.25),250,1600)*ex(.25,.045,.003),0,1),(taiko(85,.3,.7,.07),0,.8),(voice_grunt(rv(115,130),.28,(600,1050,2500)),.03,.75))
@snd('flesh',4)
def _(i): d=.3; return mix((bp(ns(d),300,2600)*ex(d,.04,.002)*(.5+np.repeat(syn.R.random(60),int(d*SR)//60+1)[:int(d*SR)]),0,1.1),(taiko(95,.22,.5,.05),0,.75),(sweep(.18,2600,900)*ex(.18,.05),0,.35))
@snd('wood',3)
def _(i): f=rv(280,360); return mix((mode(.35,(f,f*2.1,f*3.7,f*5.9),(.06,.04,.025,.014),(1,.8,.5,.4)),0,1),(bp(ns(.14),1200,6500)*(syn.R.random(int(.14*SR))>.5)*ex(.14,.025),.004,.6))
@snd('armor',3)
def _(i): return room(mix((mode(.6,(330,610,980,1720,2600),np.array([.11,.09,.07,.05,.03])*rv(.8,1.2),(1,.8,.8,.5,.4)),0,.8),(hp(ns(.05),2000)*ex(.05,.007),0,.8),(bp(ns(.3),1800,5200)*(syn.R.random(int(.3*SR))>.9)*ex(.3,.08),.03,1.2)),.3,.12)
@snd('break',1)
def _(i): return room(mix((taiko(50,1.2,1,.35),0,1),(steel(1.4,700,1,.4),0,.45),(bp(ns(.7),700,7000)*(syn.R.random(int(.7*SR))>.8)*ex(.7,.15),0,1.1),(bell(180,2.5),0,.4)),1.1,.3)
@snd('crit_in',1)
def _(i): return mix((sweep(.3,500,4200,1.2)*ex(.3,.12,.05),0,1),(steel(.8,2100,.5,.25),.10,.2))
@snd('crit',2)
def _(i): return room(mix((bp(ns(.45),200,2400)*ex(.45,.08,.002)*(.4+np.repeat(syn.R.random(90),int(.45*SR)//90+1)[:int(.45*SR)]),0,1.2),(taiko(48,1.1,.9,.3),0,1),(steel(.9,1300,1,.22),0,.25),(sweep(.35,3400,700)*ex(.35,.09),.0,.5)),.7,.2)
def voice_grunt(f,d,F,rough=.35,fall=.6):
    t=T(d); p=f*(1+.12*np.exp(-t/.04))*(1-fall*.35*t/d)*(1+rough*.12*lp(ns(d),60)*30); ph=np.cumsum(p)/SR; x=2*(ph%1)-1; x=x+rough*ns(d)*.5; e=np.minimum(1,t/.015)*np.clip((d-t)/(d*.6),0,1); y=sum(bp(x,c*.86,c*1.14,1)*g for c,g in zip(F,(1,.8,.35))); return fit(y*e,1)
@snd('grunt',5)
def _(i): return room(voice_grunt(rv(82,112),rv(.22,.42),(rv(420,560),rv(880,1150),2400),.8),.4,.18)
@snd('growl',4)
def _(i): d=rv(.7,1.1); return room(voice_grunt(rv(52,64),d,(rv(330,430),rv(700,900),2100),1.1,.2)+.35*voice_grunt(rv(78,92),d,(400,800,2000),1.2,.2),.9,.3)
@snd('death',1)
def _(i): return room(mix((voice_grunt(118,.7,(520,980,2400),.6,1.6),0,.8),(taiko(46,1.6,.5,.5),.35,.9),(bp(ns(.7),400,3000)*ex(.7,.12,.02),.4,.4)),1.2,.35)
@snd('foe_death',3)
def _(i): d=rv(.8,1.1); return room(mix((voice_grunt(rv(70,95),d,(440,860,2200),1.1,1.5),0,.8),(sweep(1.6,1800,300,.8)*ex(1.6,.5,.2),.2,.35),(kane(rv(2600,3100),1.2),.35,.05)),1.1,.35)
@snd('rise',2)
def _(i): d=.9; return mix((bp(ns(d),400,3500)*(bell_(d,.25,.16)+bell_(d,.6,.13))*(.4+np.repeat(syn.R.random(70),int(d*SR)//70+1)[:int(d*SR)]),0,1),(mode(.4,(420,830,1500),(.07,.05,.03),(1,.7,.5)),.42,.35))
@snd('glint',1)
def _(i): return room(mix((mode(.9,(2900,4350,6120,8100),(.28,.2,.13,.08),(1,.7,.5,.3),5.,.01),0,.7),(sweep(.35,3000,8000)*bell_(.35,.12,.08),0,.25)),.8,.35,9000)
@snd('grab_warn',1)
def _(i): return room(mix((bell(330,1.6,1.,1.4),0,.8),(voice_grunt(70,.6,(380,800,2200),1.2),0,.4),(sweep(.5,300,1800)*ex(.5,.2,.1),0,.4)),1.,.35)
@snd('slam',2)
def _(i): return room(mix((taiko(42,1.5,1.,.38),0,1.2),(lp(ns(.8),700)*ex(.8,.14,.002),0,1.4),(bp(ns(.7),600,5000)*(syn.R.random(int(.7*SR))>.75)*ex(.7,.16,.01),.02,.8)),.9,.25)
@snd('bow_draw',2)
def _(i): d=.75; t=T(d); return bp(ns(d)*(syn.R.random(int(d*SR))>.93+.05*np.sin(t*40)),500,2600)*np.minimum(1,t*3)*3+.25*mode(d,(210,340),(.6,.5),(1,.5),0,.4)
@snd('bow_shoot',2)
def _(i): return mix((pluck(98,.5,.5,.985,.2),0,.8),(sweep(.35,2800,900)*ex(.35,.09,.004),.01,1.),(mode(.2,(420,900),(.03,.02),(1,.6)),0,.4))
@snd('arrow_hit',2)
def _(i): return mix((mode(.3,(330,790,1500),(.05,.03,.02),(1,.7,.5)),0,1),(bp(ns(.08),900,5000)*ex(.08,.01),0,.8),(np.sin(TAU*46*T(.3))*mode(.3,(240,),(.09,),(1,)),.01,.4))
@snd('drink',1)
def _(i): return mix(*[(mix((mode(.12,(f,f*1.7),(.035,.02),(1,.4)),0,1),(bp(ns(.1),300,1500)*ex(.1,.02,.01),0,.5)),o,g) for f,o,g in((330,.28,1),(300,.50,.9),(270,.72,.8))],(bp(ns(.25),900,3000)*bell_(.25,.1,.05),0,.25))
@snd('draw',1)
def _(i): d=.42; return room(mix((sweep(d,1400,5200,1.6)*np.minimum(1,T(d)*5)*np.clip((d-T(d))/.06,0,1),0,.8),(steel(1.3,2300,1,.4),.36,.30)),.6,.25,9000)
@snd('charge',1)
def _(i): d=.9; t=T(d); return sweep(d,180,900,1.)*(t/d)**1.5+.4*np.sin(TAU*np.cumsum(55+45*t/d)/SR)*(t/d)
@snd('lock',1)
def _(i): return mix((mode(.12,(1900,3100),(.02,.012),(1,.5)),0,1))
@snd('no_stam',1)
def _(i): return bp(ns(.32),500,2400)*(bell_(.32,.10,.05)*.9)+.4*voice_grunt(105,.32,(500,1000,2400),1.2)*bell_(.32,.1,.07)
@snd('ignite',1)
def _(i): d=1.8; t=T(d); return mix((sweep(d,180,1400,.7,lambda t:np.minimum(1,t*3))*ex(d,.55,.09),0,1.2),(bp(ns(d)*(syn.R.random(int(d*SR))>.997),1200,7000)*np.minimum(1,t*2)*np.clip(d-t,0,1),0,9),(taiko(55,.8,.2,.25),.03,.5))
@snd('fire_arc',2)
def _(i): d=.7; return mix((sweep(d,250,1700,.8,lambda t:np.sin(t*3.14))*bell_(d,.22,.14),0,1.2),(bp(ns(d)*(syn.R.random(int(d*SR))>.995),1500,8000)*ex(d,.25,.05),0,6))
@snd('water_gather',1)
def _(i): d=1.5; t=T(d); return mix((bp(ns(d),200,1400)*(t/d)**2,0,1.4),(drops(1.3,40,300,1300),0,.4))
@snd('wave',1)
def _(i): d=1.9; return mix((bp(ns(d),150,2600)*(bell_(d,.35,.22)+.6*ex(d,.6,.3)),0,1.5),(drops(1.4,45,500,2400),.3,.35))
@snd('sink',1)
def _(i): return mix((lp(ns(1.2),900)*ex(1.2,.25,.05),0,1.3),(drops(1.1,34,180,700),.05,.7))
@snd('emerge',1)
def _(i): return mix((bp(ns(1.6),200,4200)*ex(1.6,.32,.02),0,1.5),(drops(1.3,50,500,2600),.05,.5),(taiko(50,.8,.4,.2),0,.6))
@snd('bell_low',1)
def _(i): return bell(108,4.,.4)
@snd('bride_bell',1)
def _(i): return room(mix((kane(2350,2.6),0,.5),(kane(3130,2.),.09,.3),(kane(2350,2.),.31,.25)),1.8,.5,8000)
@snd('bride_scream',1)
def _(i):
    d=2.4; t=T(d); f=620*(1+.35*np.sin(np.pi*np.minimum(1,t/1.2)))*(1-.25*np.clip(t-1.2,0,2))*(1+.018*np.sin(TAU*6.5*t)); y=0
    for k in range(4): ph=np.cumsum(f*(1+.012*syn.R.normal()))/SR; x=2*(ph%1)-1; y=y+x
    y=y+1.2*hp(ns(d),1500); y=sum(bp(y,c*.88,c*1.12,1)*g for c,g in((900,1.),(1500,.9),(3000,.6),(4200,.35))); return room(y*np.minimum(1,t/.12)*np.clip((d-t)/1.1,0,1),2.6,.7,6000)
@snd('bubenec',3)
def _(i): return room(mix(*[(mode(.5,np.array([3150,4420,5900,7300])*rv(.985,1.015),(.11,.08,.05,.03),(1,.6,.5,.3),7.),o+rv(0,.02),g) for o,g in((0,.7),(.085,1.),(.17,.5),(.30,.7),(.38,.35))]),1.6,.35,10000)
@snd('pickup',1)
def _(i): return room(mix((koto(587,1.6),0,.6),(koto(880,1.6),.09,.5),(cl(),0,.25)),1.,.3)
def cl(): return bp(ns(.25),900,4500)*bell_(.25,.08,.04)
@snd('paper',2)
def _(i): d=.5; return hp(ns(d),1800)*(bell_(d,.12,.05)+.8*bell_(d,.28,.06))*(.3+np.repeat(syn.R.random(120),int(d*SR)//120+1)[:int(d*SR)])
@snd('gate',1)
def _(i): d=3.4; t=T(d); q=np.cumsum(62+22*np.sin(t*1.7)+14*lp(ns(d),6)*40)/SR; x=(np.diff(np.floor(q*1.),prepend=0)>0)*1.; return room(mix((sum(bp(x,c*.93,c*1.07,1)*g for c,g in((310,1),(540,.8),(910,.6),(1500,.3)))*np.minimum(1,t*2)*np.clip((d-t)*2,0,1),0,2.),(lp(ns(d),160)*np.sin(np.pi*t/d),0,1.2),(taiko(48,1.2,.7,.3),d-.25,1.)),1.3,.3)
@snd('bridge',1)
def _(i): return room(mix(*[(mode(.35,(260*k,570*k,1100*k),(.06,.04,.02),(1,.7,.5)),o,.35) for k,o in((1,.0),(1.05,.16),(.97,.31),(1.03,.45),(1,.58),(.96,.70),(1.02,.81))],(sweep(1.3,220,90,.8)*ex(1.3,.6,.3),.8,.9),(taiko(40,1.8,1,.45),1.9,1.3),(bp(ns(.8),300,3000)*ex(.8,.12),1.9,.8)),1.2,.3)
@snd('locked',1)
def _(i): return mix((mode(.4,(210,460,820),(.09,.05,.03),(1,.7,.5)),0,1),(mode(.4,(190,430,800),(.09,.05,.03),(1,.7,.5)),.17,.7),(mode(.3,(1400,2300),(.05,.03),(1,.6)),.02,.25))
@snd('anvil',1)
def _(i): return room(mix(*[(mode(1.6,np.array([1240,2010,3370,4790])*k,(.42,.28,.16,.09),(1,.8,.6,.4),3.),o,g) for k,o,g in((1,0,1),(1.004,.42,.8),(.997,.84,1))]),.9,.25)
@snd('level',1)
def _(i): return room(mix(*[(koto(293.66*2**(n/12),2.6),k*.11,.5) for k,n in enumerate((0,1,5,7,8,12,13,17))],(bell(146.8,4,.4),.0,.45)),1.8,.4)
@snd('echo',1)
def _(i): return room(mix((flute(587,.5,.1,-2,.9),0,.35),(kane(2800,.8),.05,.12)),1.2,.5)
@snd('echo_back',1)
def _(i): return room(mix((sweep(1.2,300,2200,.8)*ex(1.2,.5,.25),0,.6),*[(koto(440*2**(n/12),2.),.12+k*.08,.4) for k,n in enumerate((0,1,5,8,12))]),1.8,.45)
@snd('death_bell',1)
def _(i): return room(mix((bell(82,8,.35,.5),.0,1),(taiko(40,2,.3,.6),0,.6)),2.5,.4,3000)
@snd('great_bell',1)
def _(i): return room(mix((bell(58.3,16,.75,.45),0,1),(bell(116.8,10,.5,.3),0,.35),(taiko(38,1.4,.9,.3),0,.55),(mode(.3,(190,430),(.05,.03),(1,.6)),0,.4)),4.5,.55,4500)
@snd('victory',1)
def _(i): return room(mix((bell(98,7,.5),0,.9),(taiko(48,2,.7,.5),0,.7),(flute(587.3,2.8,.6,-1.5,.35,-1),.6,.35),*[(koto(293.66*2**(n/12),3),1.0+k*.13,.3) for k,n in enumerate((0,5,7,12,17))]),2.5,.45)
@snd('zone',1)
def _(i): return room(mix((taiko(50,1.8,.4,.5),0,.8),(biwa(146.8,2.5),.12,.6),(biwa(220,2.2),.30,.4)),2,.4)
@snd('ui_move',1)
def _(i): return mix((mode(.10,(1250,2350),(.018,.01),(1,.5)),0,1),(bp(ns(.06),1500,5000)*ex(.06,.01),0,.25))
@snd('ui_ok',1)
def _(i): return room(mix((clap(.5),0,.6),(koto(440,1.2),.0,.35)),.5,.25)
@snd('ui_back',1)
def _(i): return mix((mode(.18,(620,1180),(.03,.02),(1,.6)),0,1),(cl(),0,.3))
# ---------- голоса: синтезатор RHVoice (голоса LGPL), дальше — своя обработка
def say(text,voice,rate=100,pitch=100):
    f=tempfile.mktemp('.wav'); subprocess.run(['RHVoice-test','-p',voice,'-r',str(rate),'-t',str(pitch),'-o',f],input=text.encode(),check=True); y,sr=sf.read(f); y=y if y.ndim==1 else y[:,0]; from math import gcd; g=gcd(SR,sr); return resample_poly(y,SR//g,sr//g)
def shift(y,k): # тон и форманты вверх: выше и моложе
    from fractions import Fraction; q=Fraction(1/k).limit_denominator(60); return resample_poly(y,q.numerator,q.denominator)
SUZU=["Папа, тут кто-то спит. Не наступи.","Я спряталась! Ты не смотришь? Ну ладно, смотри.","А почему они тебе кланяются?","Тут мокро. Возьми меня на плечи, как тогда.","Ты опять молчишь. Ты всегда молчишь, когда врёшь.","Я не замёрзла. Я больше не мёрзну, пап.","Старик наверху всё спит. Разбудим?"]
for _k,_t in enumerate(SUZU):
    def _f(i,t=_t): y=shift(say(t,'anna',78,112),1.30); y=fit(hp(y,220),1); return room(y+.10*bp(ns(len(y)/SR+.001)[:len(y)],2500,8000)*np.abs(lp(np.abs(y),12))*4,1.5,.33,7000,.02)
    S['suzu_%d'%_k]=(_f,0,{})
def murmur(voice,words,k,cut):
    def f(i): y=shift(say(words[i],voice,85,100),k); return room(lp(fit(y,1),cut),.6,.18)
    return f
S['v_orin']=(murmur('irina',["Хм… да.","Слышу, слышу.","Садись.","Вот как…"],.88,4200),4,{}); S['v_gen']=(murmur('aleksandr',["Угу.","Ну…","Ладно.","Хм."],.84,3600),4,{})
# ---------- фон: петли без шва
def loop(d,f,x=3.): # хвост вплавлен в начало
    y=f(d+x); n=int(d*SR); k=int(x*SR); w=np.linspace(0,1,k); y=y.copy(); y[:k]=y[:k]*np.sqrt(w)+y[n:n+k]*np.sqrt(1-w); return y[:n]
def st(a,b): return np.stack([a,b],1)
def slow(d,f,lo=.3): t=T(d); return lo+(1-lo)*(.5+.5*np.sin(TAU*f*t+R0())*np.sin(TAU*f*.37*t+R0()))
R0=lambda:syn.R.random()*6
def amb_wind(d): return bp(ns(d),120,700)*slow(d,.09)+.35*bp(ns(d),500,1600)*slow(d,.13,.05)**2+.10*bp(ns(d),1500,4200)*slow(d,.17,0)**2
def amb_night(d):
    y=.10*bp(ns(d),150,900)*slow(d,.07)
    for k in range(5): # сверчки
        f=rv(3300,4600); t=T(d); g=(np.sin(TAU*rv(13,19)*t+R0())>.1)*(np.sin(TAU*rv(.22,.5)*t+R0())>rv(-.2,.5)); y=y+rv(.010,.028)*np.sin(TAU*f*t)*lp(g*1.,120)
    for k in range(int(d/11)): o=int(rv(0,d-1.5)*SR); h=flute(rv(330,350),.45,0,0,.2); h2=flute(rv(290,310),.9,.1,0,.2); y[o:o+len(h)]+=.030*h; y[o+int(.55*SR):o+int(.55*SR)+len(h2)][:]+=.026*h2[:len(y[o+int(.55*SR):o+int(.55*SR)+len(h2)])]
    return y
def amb_rain(d):
    y=.5*bp(ns(d),900,7500)*slow(d,.05,.75)+.35*bp(ns(d),300,1200); im=(syn.R.random(int(d*SR))>.9993)*syn.R.random(int(d*SR)); return y+6*bp(im,1200,5000)+9*bp((syn.R.random(int(d*SR))>.9998)*1.,350,900)
def amb_water(d): 
    y=.8*lp(ns(d),420)*slow(d,.16,.35)+.3*bp(ns(d),400,1500)*slow(d,.21,.1); q=drops(d-.2,int(d*3.2),260,900); y[:len(q)]+=.16*q[:len(y)]; return y
def amb_fire(d): return .6*bp(ns(d),90,500)*slow(d,.4,.5)+7*bp((syn.R.random(int(d*SR))>.9996)*syn.R.random(int(d*SR)),900,6000)+4*bp((syn.R.random(int(d*SR))>.9999)*1.,300,1500)
for _n,_d,_p in(('wind',26,.55),('night',34,.5),('rain',20,.5),('water',24,.5),('fire',14,.55)): S['amb_'+_n]=((lambda i,n=_n,d=_d:st(loop(d,globals()['amb_'+n]),loop(d,globals()['amb_'+n]))),0,dict(peak=_p,q=.3,fade=0))
if __name__=='__main__':
    want=sys.argv[1:]
    for j,(n,(f,k,kw)) in enumerate(S.items()):
        if want and n not in want: continue
        for i in range(max(k,1)):
            seed(1000+j*17+i*131+sum(map(ord,n))); y=f(i); name=n if k in(0,1) else '%s_%d'%(n,i)
            assert np.isfinite(y).all() and np.abs(y).max()>0,n; save(name,y,**kw)
    print('готово',len(S))
