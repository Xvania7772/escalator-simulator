"""Карта проходимости: navmap.py x0 y0 x1 y1 out.png — рельеф ходьбы, столбы, стены, предметы, достижимость от старта."""
import json,sys,os,numpy as np; from PIL import Image,ImageDraw; from scipy.ndimage import label
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game','data'); j=json.load(open(D+'/world.json')); nx,ny=j['nx'],j['ny']; S=j['s']; sd=np.fromfile(D+'/sdf.bin',np.float16 if os.path.getsize(D+'/sdf.bin')==nx*ny*2 else np.float32 if os.path.getsize(D+'/sdf.bin')==nx*ny*4 else np.int8)
print(nx,ny,S,j['x0'],j['y0'],sd.size,sd.dtype)
sd=(np.fromfile(D+'/sdf.bin','u1').astype(float)-128)/16; sd=sd.reshape(ny,nx); H=np.fromfile(D+'/height.bin','<f4').reshape(ny,nx)
X0,Y0=int(j['x0']),int(j['y0']); W,Hh=nx,ny; CS=.5
def bil(A,x,y): u=(x-X0)/S; v=(y-Y0)/S; i=np.clip(u.astype(int),0,nx-2); k=np.clip(v.astype(int),0,ny-2); fu=u-i; fv=v-k; return (A[k,i]*(1-fu)+A[k,i+1]*fu)*(1-fv)+(A[k+1,i]*(1-fu)+A[k+1,i+1]*fu)*fv
yy,xx=np.mgrid[0:Hh,0:W]; cx=X0+xx*S; cy=Y0+yy*S; free=sd>.40; walk0=free.copy()
for c in j['col']:
    top=c[3]+c[5] if c[0]=='c' else c[3]+c[6]*.5; gr=bil(H,np.array([c[1]]),np.array([c[2]]))[0]
    if top<gr+.64 or (c[0]=='b' and c[3]-c[6]*.5>gr+2): continue
    r=(c[4] if c[0]=='c' else np.hypot(c[4],c[5])*.5)+.36; a,b=int((c[1]-r-X0)*2)-1,int((c[2]-r-Y0)*2)-1; n=int(4*r)+5; s=np.s_[max(0,b):b+n,max(0,a):a+n]; px=cx[s]-c[1]; py=cy[s]-c[2]
    if c[0]=='c': m=np.hypot(px,py)<r
    else: t=-c[7]; qx=px*np.cos(t)-py*np.sin(t); qy=px*np.sin(t)+py*np.cos(t); m=(abs(qx)<c[4]*.5+.36)&(abs(qy)<c[5]*.5+.36)
    free[s]&=~m
if __name__=='__main__' and len(sys.argv)>5:
    x0,y0,x1,y1=map(float,sys.argv[1:5]); K=10; im=Image.new('RGB',(int((x1-x0)*K),int((y1-y0)*K)),(20,20,24)); d=ImageDraw.Draw(im); P=lambda x,y:((x-x0)*K,(y1-y)*K)
    lab,_=label(free); L0=lab[int(-3-Y0)*2,int(0-X0)*2]
    for v in range(int(y0-Y0)*2,int(y1-Y0)*2):
        for u in range(int(x0-X0)*2,int(x1-X0)*2):
            f=free[v,u]; c=(60,110,70) if f and lab[v,u]==L0 else (120,110,40) if f else (90,40,36) if walk0[v,u] else (30,30,36); a=P(X0+u*S-.25,Y0+v*S+.25); d.rectangle((*a,a[0]+K/2-1,a[1]+K/2-1),fill=c)
    for c in j['col']:
        if c[0]=='c': a=P(c[1],c[2]); r=c[4]*K; d.ellipse((a[0]-r,a[1]-r,a[0]+r,a[1]+r),outline=(230,200,120))
        else:
            t=c[7]; q=[P(c[1]+u*np.cos(t)-v*np.sin(t),c[2]+u*np.sin(t)+v*np.cos(t)) for u,v in ((-c[4]/2,-c[5]/2),(c[4]/2,-c[5]/2),(c[4]/2,c[5]/2),(-c[4]/2,c[5]/2))]; d.polygon(q,outline=(240,150,90))
    for o in j['obj']:
        if o['t']=='hint': continue
        a=P(o['x'],o['y']); d.ellipse((a[0]-4,a[1]-4,a[0]+4,a[1]+4),fill={'foe':(255,60,60),'item':(90,200,255),'note':(255,255,255)}.get(o['t'],(255,120,255))); d.text((a[0]+5,a[1]-6),o.get('id',o['t'])[:14],fill=(255,255,255))
    for y in range(int(y0)//10*10,int(y1),10): d.text((2,P(0,y)[1]),str(y),fill=(255,255,0))
    for x in range(int(x0)//10*10,int(x1),10): d.text((P(x,0)[0],2),str(x),fill=(255,255,0))
    im.save(sys.argv[5])
