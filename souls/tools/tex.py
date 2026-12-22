"""Свои текстуры: маски с нарастающими трещинами, шелест, шум. venv/bin/python tex.py"""
import sys,os,numpy as np
from numpy import pi as PI
from PIL import Image,ImageDraw,ImageFilter
G=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game','tex'); N=1024
def fbm(r,o=6,s=4,N=N,per=False):
    a=np.zeros((N,N))
    for i in range(o):
        k=s*2**i; m=r.random((k,k)).astype('f4')
        if per: m=np.tile(m,(3,3)); q=np.asarray(Image.fromarray(m).resize((3*N,3*N),Image.BICUBIC))[N:2*N,N:2*N]
        else: q=np.asarray(Image.fromarray(m).resize((N,N),Image.BICUBIC))
        a+=q/2**i
    a-=a.min(); return a/a.max()
def save(a,n): Image.fromarray((np.clip(a,0,1)*255).round().astype('u1')).save(f'{G}/{n}.png')
def normal(h,s): gy,gx=np.gradient(h*N*s); n=np.dstack([-gx,gy,np.ones_like(h)]); n/=np.linalg.norm(n,axis=2,keepdims=True); return n*.5+.5
def mask(name,seed,base,tears,cracks,brow=1.0,moss=0.,lips=None,paint=None):
    r=np.random.default_rng(seed); v,u=np.mgrid[1:-1:N*1j,-1:1:N*1j]; a=abs(u); g=lambda x,s:np.exp(-(x/s)**2); n1,n2,n3=fbm(r),fbm(r,5,12),fbm(r,4,60); col=np.array(base)[None,None]*(1-.20*n1[...,None]**1.5)
    def mix(c,m): nonlocal col; m=np.clip(m,0,1)[...,None]; col=col*(1-m)+np.array(c)*m
    mix([.36,.27,.18],(a**4*.8+abs(v)**6*.8)*(.5+n2)); mix([.24,.18,.13],.75*np.clip(n2-.55,0,1)*3); mix([.30,.24,.18],.6*(n3>.74)*(n2>.4))
    mix([.17,.12,.09],.80*brow*g(v-.125-.22*(a-.41),.11)*g(a-.42,.27)); mix([.17,.12,.09],.6*g(a-.27-.42*np.maximum(0,-v-.12),.05)*(v<-.12)*(v>-.7))
    if tears: st=g(a-.40-.05*np.sin(v*7),.045)*(v<.10)*(v>-.62+.25*n1); st=np.maximum(st,g(u,.055)*(v>.42)*(v<.86)); mix(tears,st*np.clip(1.6*n2+.15,0,1)*.95)
    if lips: mix(lips,g(v+.465+.4*a*a,.055)*g(u,.20)*1.2)
    if paint: paint(mix,u,v,a,g,n1,n2)
    mix([.08,.05,.04],.9*g(v+.465+.55*a*a,.024)*g(u,.27)); mix([.10,.14,.06],moss*np.clip(n1*1.8-.7,0,1)*(.4+n2))
    R=np.zeros((N,N)); T=np.ones((N,N)); px=lambda p:((p[0]+1)/2*N,(1-p[1])/2*N); yy,xx=np.mgrid[:N,:N]
    def crack(p,ang,L,w,st,dep=0):
        im=Image.new('L',(N,N)); d=ImageDraw.Draw(im); q=np.array(p,float); pts=[px(q)]; kids=[]
        for i in range(max(2,int(L/.03))):
            ang+=r.normal()*.36; q=q+.03*np.array([np.cos(ang),np.sin(ang)]); pts.append(px(q))
            if dep<2 and r.random()<.17: kids.append((q.copy(),ang+r.choice([-1,1])*r.uniform(.5,1.1),L*.38,w*.62,min(.98,st+.10+.10*r.random()),dep+1))
        for i in range(len(pts)-1): d.line([pts[i],pts[i+1]],fill=255,width=max(2,int(w*(1-.65*i/len(pts)))))
        c=np.asarray(im.filter(ImageFilter.GaussianBlur(1.2)))/255.; nonlocal R,T
        near=np.asarray(im.filter(ImageFilter.MaxFilter(13)))>20; T=np.where(near&(c>=R-.02)&(T>st),st,T); R=np.maximum(R,c)
        for k in kids: crack(*k)
    for c in cracks: crack(*c)
    # у мягкой копоти вокруг трещины та же ступень, что и у самой трещины
    soft=np.asarray(Image.fromarray((R*255).astype('u1')).filter(ImageFilter.GaussianBlur(9)))/255.*1.4; from scipy.ndimage import distance_transform_edt as dt; ix=dt(R<.2,return_distances=False,return_indices=True); T=T[ix[0],ix[1]]
    save(col,name+'_diff'); save(np.dstack([R,T,soft]),name+'_crack'); save(normal(.010*n2+.006*n1+.0012*n3-.010*R*(T<.35),.33),name+'_nor')
def patterns(): # узоры тканей: волны, конопляный лист, хризантемы
    N_=512; y,x=np.mgrid[:N_,:N_]/N_
    def aa(d,w=.006): return np.clip((w-d)/w+.5,0,1)
    out=np.zeros((N_,N_)) # сэйгайха
    for r in range(6,-3,-1):
        for c in range(-1,5):
            cx=(c+.5*(r%2))/4; cy=r/8+.125; d=np.hypot(x-cx,(y-cy)); m=d<.125; g=np.zeros_like(out)
            for q in(.118,.088,.058,.028): g=np.maximum(g,aa(np.abs(d-q),.009))
            out=np.where(m,g,out)
    save(out,'pat_wave'); out=np.zeros((N_,N_)); h=1.; tri=[]
    # асаноха: ромбы 2x2, лучи из центров
    X=x*4; Y=y*4*1.1547; Y=y*2*2
    for ox in range(-1,6):
        for oy in range(-1,6):
            cx=ox+.5*(oy%2); cy=oy
            for k in range(6):
                a=k*PI/3+PI/6; L=.577; ex,ey=cx+L*np.cos(a),cy+L*np.sin(a); d=((X-cx)*(ex-cx)+(Y-cy)*(ey-cy))/L**2; d=np.clip(d,0,1); out=np.maximum(out,aa(np.hypot(X-cx-d*(ex-cx),Y-cy-d*(ey-cy)),.035))
                a2=a+PI/3; fx,fy=cx+L*np.cos(a2),cy+L*np.sin(a2); mx,my=cx+.29*2*np.cos(a+PI/6)*.577*1.0,cy+.29*2*np.sin(a+PI/6)*.577; d=np.clip(((X-ex)*(mx-ex)+(Y-ey)*(my-ey))/((mx-ex)**2+(my-ey)**2),0,1); out=np.maximum(out,aa(np.hypot(X-ex-d*(mx-ex),Y-ey-d*(my-ey)),.030)); d=np.clip(((X-fx)*(mx-fx)+(Y-fy)*(my-fy))/((mx-fx)**2+(my-fy)**2),0,1); out=np.maximum(out,aa(np.hypot(X-fx-d*(mx-fx),Y-fy-d*(my-fy)),.030))
    save(out,'pat_hemp'); out=np.zeros((N_,N_)); r=np.random.default_rng(4)
    for cx,cy,R in((.22,.24,.17),(.72,.40,.21),(.30,.72,.20),(.80,.86,.13),(.52,.06,.08),(.05,.50,.09)):
        for dx in(-1,0,1):
            for dy in(-1,0,1):
                X=x-cx-dx; Y=y-cy-dy; d=np.hypot(X,Y)/R; a=np.arctan2(Y,X); n=16
                for k,(r0,r1) in enumerate(((.62,1.),(.34,.66),(.12,.38))): p=np.abs(np.cos((a+k*.2)*n/2/(1+k*.0)))**.6; e=r0+(r1-r0)*p; out=np.maximum(out*(d>e),((d<e)&(d>r0*.55))*np.clip(p*1.5-.35,0,1))
                out=np.maximum(out,(d<.12)*1.)
    save(np.asarray(Image.fromarray((out*255).astype('u1')).filter(ImageFilter.GaussianBlur(.8)))/255.,'pat_kiku')
if __name__=='__main__':
    if 'pat' in sys.argv: patterns(); sys.exit()
    only=[a for a in sys.argv[1:]]; mask_=mask
    def mask(n,*a,**k): (not only or n in only) and mask_(n,*a,**k)
    if not only: patterns()
    mask('mask_hero',3,(.80,.755,.66),(.30,.018,.014),[((-.44,.76),-1.25,1.15,11,.0),((-.62,.52),-1.0,.55,8,.08),((-.36,.55),-.45,.75,7,.15),((.61,-.20),2.7,.45,6,.30),((.66,-.90),2.2,.40,5,.36),((.30,.95),-1.6,1.0,8,.50),((.85,.45),-2.7,.9,7,.62),((-.8,-.35),.2,1.0,7,.74),((.1,-.95),1.7,.8,7,.86)])
    dead=[((-.3,.7),-1.2,.5,5,.3),((.5,.3),2.8,.4,4,.4)]
    mask('mask_dead',11,(.30,.245,.18),None,dead,.55,paint=lambda mix,u,v,a,g,n1,n2:(mix([.16,.10,.07],.85*g(v-.13,.14)*g(a-.41,.22)),mix([.13,.08,.06],.8*g(v+.47,.07)*g(u,.36)),mix([.22,.24,.17],.7*np.clip(n1*1.6-.7,0,1)),mix([.44,.38,.30],.35*g(v-.45,.25)*g(u,.5)*n2)))
    mask('mask_oni',12,(.30,.040,.028),None,[((.5,.8),-1.8,1.3,12,.0),((.2,.3),-2.4,.5,7,.05),((-.7,-.3),.4,.5,7,.1)],.4,.55,paint=lambda mix,u,v,a,g,n1,n2:(mix([.05,.035,.03],.9*g(v-.33-.36*(a-.30),.10)*(a>.05)),mix([.62,.46,.20],.75*g(v-.14-.25*(a-.42),.13)*g(a-.42,.26)),mix([.07,.03,.025],.7*np.clip(n2*1.6-.75,0,1)),mix([.55,.42,.22],.6*g(v+.555+.35*a*a,.12)*g(u,.52))))
    mask('mask_doll',13,(.80,.775,.73),None,[((.7,.7),-2.2,.7,5,.0),((-.2,-.9),1.6,.5,5,.1)],.0,lips=(.46,.030,.035),paint=lambda mix,u,v,a,g,n1,n2:(mix([.10,.07,.07],.55*g(v-.46,.035)*g(a-.36,.12)),mix([.60,.12,.10],.55*g(v-.10,.07)*g(a-.62,.10)),mix([.05,.035,.04],.85*(np.abs(np.hypot((a-.39)/.19,(v-.085)/.055)-1)<.24)*(v>.05))))
    mask('mask_bride',14,(.60,.64,.62),(.035,.030,.045),[((-.6,.9),-1.0,1.2,7,.0),((.8,.1),2.9,.5,5,.1)],.0,lips=(.34,.012,.022),paint=lambda mix,u,v,a,g,n1,n2:(mix([.20,.28,.27],.75*g(v-.10,.16)*g(a-.41,.26)),mix([.24,.34,.29],.6*np.clip(n1*1.7-.75,0,1)),mix([.03,.02,.03],.85*(np.abs(np.hypot((a-.39)/.20,(v-.085)/.065)-1)<.30))))
    mask('mask_last',15,(.125,.115,.115),(.62,.40,.14),[((.5,.95),-1.9,1.1,9,.0),((.2,.2),-.4,.6,7,.1)],1.,paint=lambda mix,u,v,a,g,n1,n2:(mix([.42,.38,.33],.55*np.clip(n1*1.9-.95,0,1)),mix([.60,.42,.17],.7*g(v-.285-.24*(a-.36),.020)*(a>.1)*(a<.8))))
    sk=lambda mix,u,v,a,g,n1,n2:(mix([.42,.17,.12],.40*g(v+.12,.16)*g(a-.55,.18)+.35*g(u,.10)*g(v+.10,.10)),mix([.36,.15,.12],.6*g(v+.44,.045)*g(u,.20)),mix([.20,.10,.07],.45*g(v-.12,.06)*g(a-.41,.17)))
    mask('mask_orin',16,(.44,.315,.225),None,[],.15,paint=lambda mix,u,v,a,g,n1,n2:(sk(mix,u,v,a,g,n1,n2),mix([.32,.20,.14],.42*(np.sin(v*46+a*3)>.55)*g(v-.60,.22)*g(u,.6)+.40*(np.sin(v*60+a*22)>.6)*g(a-.66,.16)*g(v+.05,.35)+.5*g(a-.28-.40*np.maximum(0,-v-.12),.022)*(v<-.12)*(v>-.6))))
    mask('mask_gen',17,(.38,.245,.165),None,[],.9,paint=lambda mix,u,v,a,g,n1,n2:(sk(mix,u,v,a,g,n1,n2),mix([.10,.07,.06],.7*g(v+.62,.20)*g(a*.8,.5)*n2*1.4),mix([.08,.06,.05],.5*(n2>.62)*(n1>.5))))
    mask('mask_suzu',18,(.82,.79,.73),None,[],.0,paint=lambda mix,u,v,a,g,n1,n2:(mix([.62,.05,.035],.95*(np.abs(v-.10-.42*(a-.42)-.4*(a-.42)**2-.075)<.026)*(a>.2)*(a<.85)),mix([.62,.05,.035],.95*(g(a-.58-.2*(v+.25),.018)>.5)*(np.abs(v+.25)<.10)+.95*(g(a-.70-.2*(v+.25),.018)>.5)*(np.abs(v+.22)<.09)),mix([.62,.05,.035],.95*(np.hypot(u,(v-.55)*.8)<.075)),mix([.04,.03,.03],.95*g(v+.27,.030)*g(u,.055)),mix([.62,.05,.035],.9*g(v+.52+.3*a,.016)*(a<.26))))
