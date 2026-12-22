"""Синтез: струны, флейта, барабаны, колокола, сталь, ветер. Всё считается формулами, чужих записей нет."""
import numpy as np, soundfile as sf, os
from scipy.signal import lfilter,butter,sosfilt,fftconvolve
SR=44100; TAU=2*np.pi; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game','snd')
T=lambda d:np.arange(int(d*SR))/SR
def seed(s): global R; R=np.random.default_rng(s)
seed(1)
def ns(d): return R.normal(size=int(d*SR))
def bp(x,lo,hi,o=2): return sosfilt(butter(o,[max(20,lo)/(SR/2),min(.98,hi/(SR/2))],'band',output='sos'),x)
def lp(x,f,o=2): return sosfilt(butter(o,min(.98,f/(SR/2)),output='sos'),x)
def hp(x,f,o=2): return sosfilt(butter(o,f/(SR/2),'high',output='sos'),x)
def ex(d,tau,a=.002): t=T(d); return np.exp(-t/tau)*np.minimum(1,t/a)
def bell_(d,c,w): t=T(d); return np.exp(-((t-c)/w)**2)
def mode(d,fs,ds,am,det=0.,a=.0008): # сумма затухающих мод
    t=T(d); y=np.zeros(len(t))
    for f,q,g in zip(fs,ds,am):
        p=R.random()*TAU; y+=g*np.exp(-t/q)*(np.sin(TAU*f*t+p)+(np.sin(TAU*(f+det)*t+p*1.7) if det else 0))
    return y*np.minimum(1,t/a)
def sweep(d,f0,f1,q=1.2,shape=None): # шум с плывущей полосой: свист клинка, ткань, ветер
    n=int(d*SR); x=ns(d); y=np.zeros(n); K=14; t=np.linspace(0,1,n); f=f0*(f1/f0)**(t if shape is None else shape(t)); C=np.geomspace(min(f0,f1)*.6,max(f0,f1)*1.7,K)
    for c in C: y+=bp(x,c*.86,c*1.16,1)*np.exp(-(np.log2(f/c)*q)**2*2)
    return y
def fit(y,peak=.9): return y/(np.abs(y).max()+1e-9)*peak
def tail(y,s): return np.concatenate([y,np.zeros(int(s*SR))])
def mix(*L):
    n=max(int(o*SR)+len(y) for y,o,g in L); z=np.zeros(n)
    for y,o,g in L: i=int(o*SR); z[i:i+len(y)]+=y*g
    return z
def room(y,rt=.5,wet=.25,bright=5000,pre=.008): d=rt*1.4; h=ns(d)*np.exp(-T(d)*6.9/rt); h=lp(h,bright); h/=np.sqrt((h**2).sum()); w=fftconvolve(y,h)[:len(y)+int(d*SR)]; o=tail(y,d); w=np.pad(w,(int(pre*SR),0))[:len(o)]; o[:len(w)]+=w*wet; return o
def save(n,y,peak=.9,q=.45,fade=.02):
    y=np.asarray(y,float); y=fit(y,peak); k=int(fade*SR)
    if y.ndim==1 and k: y[-k:]*=np.linspace(1,0,k)[:len(y[-k:])]
    p=os.path.join(OUT,n+'.ogg'); f=sf.SoundFile(p,'w',SR,1 if y.ndim==1 else 2,format='OGG',subtype='VORBIS',compression_level=1-q)
    for i in range(0,len(y),SR): f.write(y[i:i+SR])
    f.close()
# ---------- инструменты
def pluck(f,d,bright=.5,damp=.9965,buzz=0.,pos=.13,body=(190,420,900),click=.3):
    n=int(d*SR); N=SR/f-.5; k=int(N); fr=N-k; x=np.zeros(n); m=int(SR/f)+2; b=ns(m/SR+.001)[:m]; b=lp(b,900+9000*bright,1); x[:m]=b; s=int(pos*SR/f)+1; x[s:]-=x[:-s]*.9
    g=damp**(1.); a=np.zeros(k+3); a[0]=1; c=.5*(1-.0)*g; a[k]-=c*(1-fr); a[k+1]-=c*(1-fr)+c*fr; a[k+2]-=c*fr; y=lfilter([1],a,x)
    if buzz: z=np.tanh(y*6/np.abs(y).max()); y=y/np.abs(y).max()+buzz*hp(np.abs(z)*z,1400)*ex(d,.5)
    y=y/np.abs(y).max(); y=y+sum(bp(y,c*.85,c*1.15,1) for c in body)*.5
    if click: y=y+click*np.pad(bp(ns(.012),1200,5000)*ex(.012,.004),(0,n-int(.012*SR)))[:n]
    return y/np.abs(y).max()*np.minimum(1,(n-np.arange(n))/(SR*.05))
def koto(f,d=3.): return pluck(f,d,.42,.9975,0,.20,(160,340,700),.15)
def biwa(f,d=2.2): return pluck(f,d,.75,.9955,.35,.10,(210,480,1100),.8)
def shami(f,d=1.3): return pluck(f,d,.85,.991,.22,.08,(300,650,1500),.9)
def bass(f,d=2.5): return pluck(f,d,.22,.9978,0,.25,(80,160),.1)
def flute(f,d,vib=.5,bend=-1.,breath=.35,end=0.,atk=.16):
    t=T(d); v=vib*np.clip((t-.35)/.9,0,1)*np.sin(TAU*(4.6+.4*np.sin(t*.9))*t+R.random()*6); c=bend*np.exp(-t/.07)+v*.32+end*np.clip((t-d+.35)/.35,0,1)**2+.05*np.sin(t*1.7); ph=TAU*np.cumsum(f*2**(c/12))/SR
    e=np.clip(t/atk,0,1)**1.4*np.clip((d-t)/.28,0,1)*(1+.18*v/max(vib,.01))*(1-.25*np.clip(t/d,0,1)); y=np.sin(ph)+.30*e*np.sin(2*ph+.4)+.16*e*np.sin(3*ph+1)+.05*np.sin(4*ph)
    n=bp(ns(d),f*.95,f*1.06,1)*3.+bp(ns(d),f*1.7,min(9000,f*6),1)*.55; return (y*.62+breath*n*(.5+1.2*np.exp(-t/.09)))*e
def taiko(f=62,d=1.6,slap=.4,tau=.42):
    t=T(d); p=TAU*np.cumsum(f*(1+.9*np.exp(-t/.018)+.12*np.exp(-t/.12)))/SR; y=np.sin(p)*np.exp(-t/tau)+.45*np.sin(p*1.59+1)*np.exp(-t/tau*2.2)+.25*np.sin(p*2.14)*np.exp(-t/tau*3.4); return np.tanh(1.5*(y+slap*lp(ns(d),1800)*np.exp(-t/.018)+.3*slap*bp(ns(d),2000,6000)*np.exp(-t/.006))*np.minimum(1,t/.0012))
def rim(d=.25): return mode(d,(820,1730,2650,3900),(.03,.022,.015,.009),(1,.7,.5,.4))+.4*bp(ns(d),2000,7000)*ex(d,.005)
def clap(d=.6): return mode(d,(1180,2410,3890,5200),(.06,.04,.025,.015),(1,.8,.5,.3))+.3*hp(ns(d),2500)*ex(d,.004)
def bell(f,d=12.,bright=.6,beat=.35): r=np.array([.5,1,1.19,1.51,2.0,2.52,2.67,3.02,4.12,5.37]); return mode(d,f*r,d*np.array([.42,.40,.26,.18,.15,.10,.09,.07,.045,.03]),(.75,1,.55,.40,.42*bright*1.6,.3*bright*1.6,.25*bright,.22*bright,.15*bright,.1*bright),beat*f/100,.002)
def kane(f=1900,d=2.5): return mode(d,f*np.array([1,1.48,2.09,2.77,3.6]),d*np.array([.32,.2,.14,.09,.06]),(1,.6,.5,.35,.2),2.2)
def pad(fs,d,cut=700,atk=2.,voices=5,form=None):
    t=T(d); y=np.zeros(len(t))
    for f in fs:
        for v in range(voices): ph=TAU*f*2**(R.normal()*.055/12)*t+R.random()*6+.25*np.sin(TAU*R.uniform(.05,.2)*t); y+=sum(np.sin(h*ph)/h**1.35 for h in range(1,9))
    y=lp(y,cut,2)
    if form: y=sum(bp(y,c*.88,c*1.12,1)*g for c,g in form)
    return y/np.abs(y).max()*np.minimum(1,t/atk)*np.clip((d-t)/atk,0,1)
OO=((350,1.),(640,.7),(2300,.08)); AH=((620,1.),(1050,.8),(2600,.15))
