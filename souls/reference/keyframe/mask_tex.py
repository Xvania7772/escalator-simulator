"""Текстура маски: кость, трещины, потёртости. python mask_tex.py <папка>"""
import sys,numpy as np
from PIL import Image,ImageDraw,ImageFilter
out=sys.argv[1]; N=1024; r=np.random.default_rng(3)
def fbm(o=6,s=4):
    a=np.zeros((N,N))
    for i in range(o):
        k=s*2**i; a+=np.asarray(Image.fromarray(r.random((k,k)).astype('f4')).resize((N,N),Image.BICUBIC))/2**i
    a-=a.min(); return a/a.max()
v,u=np.mgrid[1:-1:N*1j,-1:1:N*1j]; a=abs(u); g=lambda x,s:np.exp(-(x/s)**2)
n1,n2=fbm(),fbm(5,12)
col=np.array([.80,.755,.66])[None,None]*(1-.22*n1[...,None]**1.5)
def mix(c,m): 
    global col; m=np.clip(m,0,1)[...,None]; col=col*(1-m)+np.array(c)*m
mix([.36,.27,.18],(a**4*.8+abs(v)**6*.8)*(.5+n2)); mix([.24,.18,.13],.75*np.clip(n2-.55,0,1)*3)
mix([.20,.15,.11],.70*g(v-.125-.22*(a-.41),.11)*g(a-.42,.27)); mix([.17,.12,.09],.6*g(a-.27-.42*np.maximum(0,-v-.12),.05)*(v<-.12)*(v>-.7))
st=g(a-.40-.05*np.sin(v*7),.045)*(v<.10)*(v>-.62+.25*n1); st=np.maximum(st,g(u,.055)*(v>.42)*(v<.86)); mix([.30,.018,.014],st*np.clip(1.6*n2+.15,0,1)*.95)
mix([.08,.05,.04],.9*g(v+.465+.55*a*a,.028)*g(u,.27))
im=Image.new('L',(N,N)); d=ImageDraw.Draw(im); px=lambda p:((p[0]+1)/2*N,(1-p[1])/2*N)
def crack(p,ang,L,w,dep=0):
    q=np.array(p,float); pts=[px(q)]
    for i in range(int(L/.03)):
        ang+=r.normal()*.38; q=q+.03*np.array([np.cos(ang),np.sin(ang)]); pts.append(px(q))
        if dep<2 and r.random()<.16: crack(q,ang+r.choice([-1,1])*r.uniform(.5,1.1),L*.35,w*.6,dep+1)
    for i in range(len(pts)-1): d.line([pts[i],pts[i+1]],fill=255,width=max(1,int(w*(1-.7*i/len(pts)))))
crack((-.44,.76),-1.25,1.15,11); crack((-.62,.52),-1.0,.55,8); crack((-.36,.55),-.45,.75,7); crack((.61,-.20),2.7,.45,6); crack((.66,-.90),2.2,.40,5)
c=np.asarray(im.filter(ImageFilter.GaussianBlur(1.0)))/255; soft=np.asarray(im.filter(ImageFilter.GaussianBlur(9)))/255
mix([.20,.14,.10],soft*1.1); mix([.015,.012,.01],c*1.3)
core=np.asarray(im.filter(ImageFilter.GaussianBlur(1.6)))/255.; em=np.clip(core*1.5-.45,0,1)*np.clip(1.7*g(np.hypot(u+.40,v-.38),.42),0,1); Image.fromarray((np.dstack([em,em*.33,em*.06])*255).astype('u1')).save(out+'/mask_emit.png')
Image.fromarray((np.clip(col,0,1)**(1/1.0)*255).astype('u1')).save(out+'/mask_albedo.png')
h=.010*n2+.006*n1-.05*c-.012*soft; gy,gx=np.gradient(h*N/3.0); nn=np.dstack([-gx,gy,np.ones_like(h)]); nn/=np.linalg.norm(nn,axis=2,keepdims=True)
Image.fromarray(((nn*.5+.5)*255).astype('u1')).save(out+'/mask_normal.png')
