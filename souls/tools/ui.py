"""Интерфейс тушью: мазки, бумага, кляксы, иконки. -> game/ui/*.png"""
import os,math,numpy as np
from PIL import Image,ImageDraw,ImageFilter
from scipy.ndimage import gaussian_filter as gf,zoom
O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game','ui'); os.makedirs(O,exist_ok=True); r=np.random.default_rng(11)
def noise(h,w,s,o=4):
    a=np.zeros((h,w)); k=1
    for i in range(o): g=r.random((max(2,int(h/s*2**i)+2),max(2,int(w/s*2**i)+2))); z=zoom(g,((h+1)/g.shape[0],(w+1)/g.shape[1]),order=1)[:h,:w]; a+=z*k; k*=.5
    return (a-a.min())/(a.max()-a.min())
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def save(n,a,rgb=(255,255,255)): h,w=a.shape; im=np.zeros((h,w,4),'u1'); im[...,:3]=rgb; im[...,3]=(np.clip(a,0,1)*255).astype('u1'); Image.fromarray(im).save(f'{O}/{n}.png')
def brush(w,h,dry=.5,taper=.12,seed=1):
    y,x=np.mgrid[0:h,0:w]; u=x/w; v=y/h*2-1; hair=noise(h,8,3,2)[:, :1]; hair=np.repeat(hair,w,1); st=zoom(r.random((h//2,6)),(2,w/6),order=1)[:h,:w]; n=noise(h,w,40); e=.80+.10*np.sin(u*5+seed)+.10*(noise(4,w,60)[0]-.5)
    edge=ss(e+.06,e-.10,np.abs(v+.06*np.sin(u*3+seed))); a=edge*ss(0,.012,u-.01-.03*n)*ss(1.0,.86,u+.10*st*dry); wear=ss(.30,1.,u)*dry; return a*np.clip(1-wear*np.clip(st*1.9-.35,0,1),0,1)*(.88+.2*n)
save('brush',brush(1024,128,.9,seed=2)); save('brush2',brush(1024,96,.5,seed=5)); save('stroke',brush(1024,28,.8,seed=7))
# полоса жизни: ровное тело и рваный край
def bar(n,w,h): y,x=np.mgrid[0:h,0:w]; v=np.abs(y/h*2-1); q=noise(h,w,14); a=ss(1.0,.72,v+.30*(q-.5))*ss(0,.008,x/w)*ss(1,.985,x/w+.01*(q-.5)); save(n,a*(.80+.25*noise(h,w,70)))
bar('bar',1024,40); bar('barthin',1024,20)
# бумага васи
h,w=1024,1024; a=noise(h,w,300)*.5+noise(h,w,30)*.25+r.random((h,w))*.12; f=Image.new('L',(w,h),0); d=ImageDraw.Draw(f)
for i in range(700):
    x,y=r.random(2)*w; an=r.random()*6.28; L=r.uniform(20,110); c=r.uniform(-1.6,1.6); p=[]
    for t in np.linspace(0,1,9): p.append((x+math.cos(an+c*t)*L*t,y+math.sin(an+c*t)*L*t))
    d.line(p,fill=int(r.uniform(40,130)),width=1)
fib=np.asarray(f.filter(ImageFilter.GaussianBlur(.7)),float)/255; b=.80+.12*(a-.4)-.10*fib; yy,xx=np.mgrid[0:h,0:w]; vg=np.hypot(xx/w-.5,yy/h-.5); b*=1-.40*ss(.30,.75,vg); im=np.stack([b*.93,b*.87,b*.74],-1); ed=ss(0,.030,np.minimum(np.minimum(xx,w-xx),np.minimum(yy,h-yy))/w-.012*noise(h,w,24)); Image.fromarray((np.dstack([np.clip(im,0,1),ed])*255).astype('u1')).save(O+'/paper.png')
# тёмная тушевая подложка и виньетка
v=np.hypot((xx/w-.5)*2,(yy/h-.5)*2); save('ink',ss(1.0,.35,v+.75*(noise(h,w,160)-.5))[::2,::2],(10,10,13)); save('vign',ss(.55,1.35,np.hypot((xx/w-.5)*2,(yy/h-.5)*2)+.18*(noise(h,w,200)-.5))[::2,::2],(0,0,0)); save('blood',(ss(.70,1.30,v+.55*(noise(h,w,90)-.5))*(.6+.4*noise(h,w,40)))[::2,::2],(110,6,4))
# энсо — круг одним мазком
n_=768; y,x=np.mgrid[0:n_,0:n_]; X=(x/n_-.5)*2; Y=(y/n_-.5)*2; R=np.hypot(X,Y); A=(np.arctan2(Y,X)+math.pi*1.35)%(2*math.pi)/(2*math.pi); wd=.085*(.45+1.0*ss(0,.12,A)*(1-.65*A)); rr=.74+.03*np.sin(A*7); st=zoom(r.random((60,5)),(1,40),order=1); si=np.clip(((R-rr+wd)/(2*wd)*59).astype(int),0,59); sj=np.clip((A*199).astype(int),0,199); hairs=st[si,sj]; e=ss(1.0,.75,np.abs(R-rr)/wd+.25*(noise(n_,n_,20)-.5)); save('enso',e*ss(1.0,.93,A+.05*hairs)*np.clip(1.25-ss(.35,1.0,A)*hairs*1.5,0,1))
# мишень, горлянка, оружие
def icon(n,fn,s=256):
    im=Image.new('L',(s*4,s*4),0); d=ImageDraw.Draw(im); fn(d,s*4); a=np.asarray(im.resize((s,s),Image.LANCZOS),float)/255; q=noise(s,s,18); save(n,ss(.30,.62,gf(a,1.2)+.30*(q-.5)*(a>.02))*(.82+.25*noise(s,s,60)))
icon('lock',lambda d,s:(d.polygon([(s*.5,s*.18),(s*.60,s*.5),(s*.5,s*.82),(s*.40,s*.5)],fill=255)),64)
def gourd(d,s): d.ellipse([s*.24,s*.44,s*.76,s*.94],fill=255); d.ellipse([s*.33,s*.18,s*.67,s*.52],fill=255); d.rectangle([s*.455,s*.05,s*.545,s*.24],fill=255); d.line([(s*.33,s*.47),(s*.67,s*.47)],fill=0,width=int(s*.035)); d.line([(s*.67,s*.47),(s*.86,s*.66)],fill=255,width=int(s*.03))
icon('gourd',gourd)
def kat(d,s,x0=.10,y0=.90,L=1.,c=.10,w=.030):
    P=[];Q=[]
    for t in np.linspace(0,1,30): x=x0+.80*t*L; y=y0-.80*t*L-c*math.sin(t*math.pi)*.6; ww=w*(1 if t<.92 else (1-t)/.08); P.append((s*(x-ww*.7),s*(y-ww*.7))); Q.append((s*(x+ww*.7),s*(y+ww*.7)))
    d.polygon(P+Q[::-1],fill=255); gx,gy=x0+.24*L,y0-.24*L-.05; d.line([(s*(gx-.07),s*(gy-.07)),(s*(gx+.07),s*(gy+.07))],fill=255,width=int(s*.05))
icon('katana',lambda d,s:kat(d,s)); icon('twin',lambda d,s:(kat(d,s,.08,.72,.68,.08),kat(d,s,.30,.94,.68,.08)))
def nag(d,s): d.line([(s*.08,s*.92),(s*.62,s*.38)],fill=255,width=int(s*.035)); P=[(.60,.36),(.70,.22),(.84,.12),(.93,.12),(.84,.24),(.74,.36),(.66,.42)]; d.polygon([(s*a,s*b) for a,b in P],fill=255); d.line([(s*.55,s*.37),(s*.65,s*.47)],fill=255,width=int(s*.03))
icon('naginata',nag)
def mk(P): return lambda d,s:[d.polygon([(s*a,s*b) for a,b in p],fill=255) for p in P]
icon('ore',mk([[(.2,.6),(.38,.25),(.66,.2),(.84,.48),(.7,.8),(.36,.84)]])); icon('suzu',lambda d,s:(d.ellipse([s*.24,s*.34,s*.76,s*.86],fill=255),d.rectangle([s*.47,s*.6,s*.53,s*.9],fill=0),d.ellipse([s*.45,s*.55,s*.55,s*.65],fill=0),d.arc([s*.38,s*.10,s*.62,s*.40],0,360,fill=255,width=int(s*.04))))
icon('seed',lambda d,s:d.polygon([(s*.5,s*.12),(s*.72,s*.45),(s*.66,s*.78),(s*.5,s*.9),(s*.34,s*.78),(s*.28,s*.45)],fill=255))
icon('doll',lambda d,s:(d.ellipse([s*.34,s*.08,s*.66,s*.40],fill=255),d.polygon([(s*.5,s*.36),(s*.80,s*.90),(s*.20,s*.90)],fill=255),d.line([(s*.18,s*.50),(s*.82,s*.50)],fill=255,width=int(s*.07)),d.ellipse([s*.41,s*.20,s*.47,s*.26],fill=0)))
icon('ribbon',lambda d,s:(d.line([(s*.15,s*.3),(s*.4,s*.45),(s*.6,s*.3),(s*.85,s*.5)],fill=255,width=int(s*.12),joint='curve'),d.line([(s*.4,s*.45),(s*.3,s*.88)],fill=255,width=int(s*.10)),d.line([(s*.55,s*.4),(s*.68,s*.85)],fill=255,width=int(s*.10))))
icon('sandal',lambda d,s:(d.ellipse([s*.30,s*.08,s*.70,s*.92],fill=255),d.line([(s*.5,s*.28),(s*.34,s*.52)],fill=0,width=int(s*.05)),d.line([(s*.5,s*.28),(s*.66,s*.52)],fill=0,width=int(s*.05))))
icon('hammer',lambda d,s:(d.rectangle([s*.18,s*.16,s*.78,s*.42],fill=255),d.rectangle([s*.45,s*.40,s*.55,s*.92],fill=255))); icon('comb',lambda d,s:(d.pieslice([s*.12,s*.16,s*.88,s*.92],180,360,fill=255),[d.rectangle([s*(.16+.058*i),s*.54,s*(.19+.058*i),s*.80],fill=255) for i in range(12)]))
icon('seal',lambda d,s:(d.rectangle([s*.2,s*.2,s*.8,s*.8],fill=255),[d.line([(s*a,s*.3),(s*a,s*.7)],fill=0,width=int(s*.05)) for a in(.35,.5,.65)],d.line([(s*.28,s*.5),(s*.72,s*.5)],fill=0,width=int(s*.05)))); icon('rope',lambda d,s:[d.line([(s*(.2+.12*i),s*.78),(s*(.38+.12*i),s*.24)],fill=255,width=int(s*.075)) for i in range(4)]); icon('note',lambda d,s:(d.rectangle([s*.26,s*.12,s*.74,s*.88],fill=255),[d.line([(s*a,s*.24),(s*a,s*.74)],fill=0,width=int(s*.028)) for a in(.38,.5,.62)])); icon('echo',lambda d,s:(d.ellipse([s*.32,s*.42,s*.68,s*.84],fill=255),d.polygon([(s*.34,s*.56),(s*.46,s*.10),(s*.60,s*.34),(s*.67,s*.58)],fill=255)))
print(len(os.listdir(O)))
