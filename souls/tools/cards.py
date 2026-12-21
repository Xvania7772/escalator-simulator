"""Текстуры листвы с прозрачностью: клён, кедр, бамбук, сосна. Рисуются с четырёхкратным запасом. venv/bin/python cards.py"""
import os,math,numpy as np
from PIL import Image,ImageDraw,ImageFilter
G=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game','tex'); S=2048
class Sheet:
    def __init__(s,seed): s.r=np.random.default_rng(seed); s.a=Image.new('RGBA',(S,S),(0,0,0,0)); s.n=Image.new('RGB',(S,S),(128,128,255)); s.da=ImageDraw.Draw(s.a); s.dn=ImageDraw.Draw(s.n)
    def poly(s,p,c,n): 
        q=[(x*S,y*S) for x,y in p]; s.da.polygon(q,fill=tuple(int(max(0,min(255,v*255))) for v in c)+(255,)); s.dn.polygon(q,fill=tuple(int((v*.5+.5)*255) for v in n))
    def line(s,p,w,c,n=(0,0,1)): q=[(x*S,y*S) for x,y in p]; s.da.line(q,fill=tuple(int(max(0,min(255,v*255))) for v in c)+(255,),width=max(1,int(w*S)),joint='curve'); s.dn.line(q,fill=tuple(int((v*.5+.5)*255) for v in n),width=max(1,int(w*S)))
    def save(s,name,out=1024):
        a=np.asarray(s.a).astype('f4'); al=a[...,3:]/255; rgb=a[...,:3]*al; b=Image.fromarray(np.clip(np.dstack([rgb,a[...,3:]]),0,255).astype('u1'))
        # цвет растекается под прозрачные места, чтобы края не темнели
        acc=np.zeros((S,S,3),'f4'); w=np.zeros((S,S,1),'f4')
        for k in(2,6,18,50): bl=np.asarray(b.filter(ImageFilter.GaussianBlur(k))).astype('f4'); m=(w<.02).astype('f4'); acc+=m*bl[...,:3]/np.maximum(bl[...,3:]/255,1e-3)*(bl[...,3:]>3); w+=m*(bl[...,3:]>3)
        col=np.where(al>.5,a[...,:3],acc); im=np.dstack([np.clip(col,0,255),a[...,3:]]).astype('u1'); Image.fromarray(im).resize((out,out),Image.LANCZOS).save(f'{G}/{name}_diff.png'); s.n.resize((out,out),Image.LANCZOS).save(f'{G}/{name}_nor.png')
def tilt(r,k=.55): v=np.array([r.normal()*k,r.normal()*k,1.]); return v/np.linalg.norm(v)
def maple(name,cols,seed):
    s=Sheet(seed); r=s.r
    def leaf(x,y,an,z,c):
        n=tilt(r); fx=max(.45,abs(n[2])); lobes=[(-128,.42),(-82,.74),(-40,.93),(0,1.05),(40,.93),(82,.74),(128,.42)]; P=[]; ca,sa=math.cos(an),math.sin(an)
        def tr(a,l): u=math.sin(math.radians(a))*l*z*fx; v=-math.cos(math.radians(a))*l*z; return (x+u*ca-v*sa,y+u*sa+v*ca)
        P.append(tr(180,.10))
        for i,(a,l) in enumerate(lobes):
            if i: P.append(tr((a+lobes[i-1][0])/2,.30))
            for da,k in((-9,.55),(-6,.60),(-5,.78),(0,1),(5,.78),(6,.60),(9,.55)): P.append(tr(a+da,l*k))
        sh=.72+.5*r.random(); s.poly(P,np.array(c)*sh,n)
        for a,l in lobes: s.line([tr(0,0),tr(a,l*.86)],.0011,np.array(c)*sh*1.35)
        for a,l in lobes[2:5]: s.poly([tr(a,.05),tr(a-7,l*.55),tr(a,l*.9)],np.array(c)*sh*.82,n)
        s.line([tr(180,.10),tr(180,.75)],.0016,np.array(c)*.5)
    for gx in range(2):
        for gy in range(2):
            ox,oy=gx*.5,gy*.5
            for k in range(3): 
                p=[(ox+.25,oy+.48)]; a=-PI2+(k-1)*.55
                for j in range(8): a+=r.normal()*.16; q=p[-1]; p.append((q[0]+math.cos(a)*.052,q[1]+math.sin(a)*.052))
                s.line(p,.0035-.0008*k,(.10,.06,.05))
            L=[]
            for k in range(34): 
                while True:
                    x,y=r.uniform(.05,.45),r.uniform(.05,.45)
                    if math.hypot(x-.25,y-.25)<.205: break
                L.append((ox+x,oy+y,r.random()*TAU_,r.uniform(.034,.050),cols[r.integers(len(cols))]))
            for l in L: leaf(*l)
    s.save(name)
PI2=math.pi/2; TAU_=math.tau
def cedar(name,seed,c0,c1,snow=0,step=.012,ln=.030,droop=.5):
    s=Sheet(seed); r=s.r
    def sprig(x,y,a,L,dep):
        n=int(L/step); p=[(x,y)]
        for i in range(n):
            a+=r.normal()*.07+ (PI2-a)*.02*droop; x+=math.cos(a)*step; y+=math.sin(a)*step; p.append((x,y)); q=i/n
            if dep<2 and r.random()<(.55 if dep==0 else .35) and q<.85: sprig(x,y,a+r.choice([-1,1])*r.uniform(.45,.85),L*(1-q)*.62+.03,dep+1)
        s.line(p,.0030 if dep==0 else .0018,(.13,.09,.06))
        for i,(u,v) in enumerate(p):
            q=i/len(p); l=ln*(1-.55*q)*(.7+.5*r.random())
            for sd in(-1,1):
                for k in range(2): b=a+sd*r.uniform(.45,1.0); m=np.array(c0)*(1-r.random())+np.array(c1)*r.random(); m=m*(.6+.8*r.random()); nn=tilt(r,.5); dx,dy=math.cos(b)*l,math.sin(b)*l; w=.0021; s.poly([(u-dy/l*w,v+dx/l*w),(u+dx,v+dy),(u+dy/l*w,v-dx/l*w)],m if r.random()>snow else (.85,.88,.94),nn)
    for gx in range(2):
        for gy in range(2):
            for k in range(3): sprig(gx*.5+.25+r.normal()*.03,gy*.5+.03,PI2+(k-1)*.35+r.normal()*.08,.40-.05*abs(k-1),0)
    s.save(name)
def bamboo(name,seed):
    s=Sheet(seed); r=s.r
    for gx in range(2):
        for gy in range(2):
            ox,oy=gx*.5,gy*.5
            for t in range(3):
                x,y=ox+.25,oy+.04; a=PI2+(t-1)*.55+r.normal()*.1; p=[(x,y)]
                for j in range(9):
                    a+=r.normal()*.12; x+=math.cos(a)*.040; y+=math.sin(a)*.040; p.append((x,y))
                    for k in range(3):
                        b=a+r.choice([-1,1])*r.uniform(.25,.9); L=r.uniform(.085,.14); w=r.uniform(.0065,.0095); c=np.array((.20,.30,.09))*(1-r.random())+np.array((.40,.42,.15))*r.random(); 
                        if r.random()<.12: c=np.array((.50,.40,.20))
                        c=c*(.6+.7*r.random()); n=tilt(r,.5); dx,dy=math.cos(b),math.sin(b); P=[]; Q=[]
                        for q in np.linspace(0,1,8): ww=w*math.sin(min(1,q*1.6+.12)*PI2)*(1-q)**.55*1.3; cx,cy=x+dx*L*q,y+dy*L*q+.018*q*q; P.append((cx-dy*ww,cy+dx*ww)); Q.append((cx+dy*ww,cy-dx*ww))
                        s.poly(P+Q[::-1],c,n); s.line([(x,y),(x+dx*L,y+dy*L+.018)],.0009,c*1.4)
                s.line(p,.0022,(.35,.38,.18))
    s.save(name)
if __name__=='__main__':
    maple('maple',[(.62,.055,.030),(.52,.035,.028),(.72,.13,.035),(.42,.025,.025),(.66,.09,.03)],3)
    cedar('cedar',5,(.045,.085,.045),(.10,.15,.065)); cedar('pine_snow',7,(.05,.09,.06),(.09,.13,.08),.42,.011,.038,.2); bamboo('bambooleaf',9)
