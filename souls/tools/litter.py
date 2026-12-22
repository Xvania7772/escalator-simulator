"""Ковёр из кленовых листьев: бесшовная текстура. RGB — цвет, A — порядок появления (выше порог — реже листья). + нормаль."""
import os,math,numpy as np
from PIL import Image,ImageDraw,ImageFilter
G=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game','tex'); N=2048; r=np.random.default_rng(5); LB=[(-128,.42),(-82,.74),(-40,.93),(0,1.05),(40,.93),(82,.74),(128,.42)]
C=Image.new('RGB',(N,N),(20,8,5)); K=Image.new('L',(N,N),0); H=Image.new('L',(N,N),0); dc,dk,dh=map(ImageDraw.Draw,(C,K,H)); n=2300
for k in range(n):
    x,y=r.random(2)*N; an=r.random()*6.283; z=r.uniform(38,66); sq=r.uniform(.55,1.); rank=int(30+225*(k/n)); ca,sa=math.cos(an),math.sin(an); w=r.uniform(-.25,.25)
    def tr(a,l): u=math.sin(math.radians(a))*l*z*sq; v=-math.cos(math.radians(a))*l*z; u+=w*v*v/z; return (u*ca-v*sa,u*sa+v*ca)
    P=[tr(180,.10)]
    for i,(a,l) in enumerate(LB):
        if i: P.append(tr((a+LB[i-1][0])/2,.32))
        for da,q in((-10,.52),(-5,.78),(0,1),(5,.78),(10,.52)): P.append(tr(a+da,l*q))
    t=r.random(); c=np.array([.50,.028,.018]) if t<.50 else np.array([.62,.13,.025]) if t<.60 else np.array([.24,.030,.022]) if t<.80 else np.array([.20,.115,.06]); c=c*r.uniform(.55,1.15); col=tuple(int(255*min(1,v)**(1/2.2)) for v in c); vein=tuple(int(min(255,v*1.22+10)) for v in col); h=int(70+185*r.random())
    for ox in(-N,0,N):
        for oy in(-N,0,N):
            if not(-90<x+ox<N+90 and -90<y+oy<N+90): continue
            sh=[(p[0]+x+ox+5,p[1]+y+oy+6) for p in P]; Q=[(p[0]+x+ox,p[1]+y+oy) for p in P]
            dc.polygon(Q,fill=col); dk.polygon(Q,fill=rank); dh.polygon(Q,fill=h); o=(x+ox,y+oy)
            for a,l in LB: e=tr(a,l*.85); dc.line([o,(e[0]+o[0],e[1]+o[1])],fill=vein,width=2); dh.line([o,(e[0]+o[0],e[1]+o[1])],fill=max(0,h-40),width=2)
            e=tr(180,.75); dc.line([o,(e[0]+o[0],e[1]+o[1])],fill=vein,width=3); dk.line([o,(e[0]+o[0],e[1]+o[1])],fill=rank,width=3)
h=np.asarray(H.filter(ImageFilter.GaussianBlur(1.6)),float)/255; ao=np.clip(1-(np.asarray(H.filter(ImageFilter.GaussianBlur(14)),float)/255-h)*1.4,.35,1.15); c=np.clip(np.asarray(C,float)*ao[...,None]**.6,0,255).astype('u1')
Image.fromarray(np.dstack([c,np.asarray(K)]),'RGBA').resize((1024,1024),Image.LANCZOS).save(G+'/litter_diff.png')
gx=np.roll(h,-1,1)-np.roll(h,1,1); gy=np.roll(h,-1,0)-np.roll(h,1,0); q=np.dstack([-gx*4,gy*4,np.ones_like(h)]); q/=np.linalg.norm(q,axis=2,keepdims=True); Image.fromarray(((q*.5+.5)*255).astype('u1')).resize((1024,1024),Image.LANCZOS).save(G+'/litter_nor.png')
