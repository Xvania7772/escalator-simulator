"""Свои текстуры: маски с нарастающими трещинами, шелест, шум. venv/bin/python tex.py"""
import sys,os,numpy as np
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
if __name__=='__main__':
    mask('mask_hero',3,(.80,.755,.66),(.30,.018,.014),[((-.44,.76),-1.25,1.15,11,.0),((-.62,.52),-1.0,.55,8,.08),((-.36,.55),-.45,.75,7,.15),((.61,-.20),2.7,.45,6,.30),((.66,-.90),2.2,.40,5,.36),((.30,.95),-1.6,1.0,8,.50),((.85,.45),-2.7,.9,7,.62),((-.8,-.35),.2,1.0,7,.74),((.1,-.95),1.7,.8,7,.86)])
