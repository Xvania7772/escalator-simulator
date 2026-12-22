"""Все, кроме героя: враги, боссы, живые. venv/bin/python folk.py <имя> <out.glb>"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from parts import *
P5=((-PI/2,.72),(-.52,.62),(PI+.52,.62),(.55,.66),(PI-.55,.66)); ALL=(0,TAU)
def legs(s,puff=.05,r=.142,mat='hakama',wrap='wrap',splint='lacquer',sandal='straw',cord='cord',res=(28,44),foot_='wrap',nsp=5):
    kz=s.N['lowerleg.l'].z
    for k in 'lr':
        foot(s,k,foot_,sandal); shin(s,k,wrap=wrap,splint=splint,top=kz-.03,cord=cord,nsp=nsp)
    hakama(s,mat,r=r,puff=puff,cord=cord,res=res)
def arms(s,glove='glove',base='sleeve_in',splint='steel',cord='cord',plate='lacquer',size=1.,claw=0,claw_mat=None,sl=None,**kw):
    for k in 'lr':
        kote(s,k,base,splint,cord); hand(s,k,glove,size,plate,claw,claw_mat)
        if sl: sleeve(s,k,sl,**kw)
def thighs(s,mat,r=.066):
    kz=s.N['lowerleg.l'].z
    for k in 'lr': h=s.N['upperleg.'+k]; K=s.N['lowerleg.'+k]; q=np.linspace(0,1,9); s.tube([A(lerp(h.x,K.x,u),lerp(h.y,K.y+.010,u),lerp(h.z-.02,kz-.05,u)) for u in q],lambda u:r*(1-.18*u),mat,legw(s,k),14,us=3)
def cone_ears(s,mat,hc): # уши лисьей маски
    for x in(1,-1):
        P=[]
        for q in np.linspace(0,1,6): r=.030*(1-q)**.7+.001; P.append(np.array([[math.cos(a)*r*1.1,math.sin(a)*r*.35,0] for a in np.arange(10)/10*TAU])+hc+A(x*(.052+.012*q),-.062+.010*q,.085+.075*q))
        s.add(grid(np.array(P),True,True),mat,'head')
def rags_strip(s,name,parent,p,L,w,mat,seed=0,n=2,kind='cord',d=(0,-.02,-1)):
    p=np.array(p,float); d=np.array(d,float); d/=np.linalg.norm(d); R,C=14,5; P=[]
    for i in range(R): q=i/(R-1); P.append([p+d*L*q*(1-.12*abs(e)*2*(q>.9)+.10*(q>.85)*nz(e*9,seed,1))+A(e*w*(1-.25*q),.012*math.sin(q*7+seed+e*4),0) for e in np.linspace(-.5,.5,C)])
    P=np.array(P); ch=s.chain(name,parent,[p+d*L*i/n for i in range(n+1)],kind=kind); W={ch[0]:lambda Q:0}
    def wt(Q): u=np.clip((Q-p)@d/L,0,1)*n; o={parent:1-ss(0,.35,u)}; m=ss(0,.35,u); 
    def wt(Q):
        u=np.clip((Q-p)@d/L,0,1)*n; m=ss(0,.35,u); o={parent:1-m}
        for i,b in enumerate(ch): o[b]=m*(ss(i-.4,i+.4,u) if i else 1)*((1-ss(i+.6,i+1.4,u)) if i<n-1 else 1)
        return o
    s.add(grid(P,us=3),mat,wt,solid=.003,flex=.25)
def shide(s,name,parent,p,k=1.): # бумажная молния на священном канате
    p=np.array(p,float); ch=s.chain(name,parent,[p,p+A(0,-.01,-.20*k)],kind='cord')[0]
    for i in range(4): x=.022*(1 if i%2 else -1)*k; z=-.05*i*k; s.add(grid(np.array([[p+A(x-.026*k,-.004*i,z),p+A(x+.026*k,-.004*i,z)],[p+A(x-.026*k,-.004*i-.003,z-.062*k),p+A(x+.026*k,-.004*i-.003,z-.062*k)]])),'shide',{ch:1},solid=.0015,flex=.3)
def shimenawa(s,c,rx,ry,r,parent,name='naw',mat='rope',tilt=0,n=6,shd=5,a0=-PI/2):
    c=np.array(c,float); q=np.linspace(0,TAU,90); cen=lambda q:np.stack([c[0]+np.cos(q)*rx,c[1]+np.sin(q)*ry,c[2]+tilt*np.cos(q)+0*q],-1)
    for k in range(3): ph=q*9+k*TAU/3; o=np.stack([np.cos(q)*np.cos(ph),np.sin(q)*np.cos(ph),np.sin(ph)],-1)*r*.55; s.tube(cen(q)+o,r*.62,mat,parent,8,us=9)
    for i in range(shd): a=a0+(i-(shd-1)/2)*.62; shide(s,'%s%d'%(name,i),parent,cen(np.array(a))+A(math.cos(a)*r*1.2,math.sin(a)*r*1.2,-r*.6),1.0)
    it=[]
    for k in range(60): a=a0+s.rng.normal()*1.6; p=cen(np.array(a)); d=A(math.cos(a),math.sin(a),0); it.append((np.array([p,p+d*r*1.4+A(0,0,-.02),p+d*r*1.7+A(0,0,-.05-.06*s.rng.random())]),lambda u:.0026*(1-.7*u)))
    s.tubes(it,mat,parent,3)
def finish(s,out,rays=12,**ex): s.extra=ex; s.finish(out,rays=rays); return s
# ---------- враги
def foot_(out):
    """Пехотинец: ржавая плоская каска, иссохшее лицо, один наплечник, полы в клочьях."""
    s=Char('Foot',dict(sho=.84,uarm=.86,seed=11)); hp,chz,shz,hz,kz=zz(s)
    legs(s,mat='earth',wrap='wrap_d',splint=None,sandal='straw',cord='rope',puff=.035,r=.128); torso(s,'earth',.92); collar(s,'wrap_d',.95)
    arms(s,'skin_d','wrap_d',None,'rope',None,.98,.022,'nail',sl='earth',L=.8,r1=.092,seed=5,rag=1.5,res=(20,30))
    cuirass(s,'lacq_r',rx=(.186,.188,.166,.150),ry=(.130,.132,.116,.106),rows=5,nl=16,cord='cord_o',edge='edge_r',every=3,button='iron'); tassets(s,P5,'lacq_r',rows=3,step=.055,h=.068,rx=.182,ry=.156,fl=.026,cord='cord_o',edge='edge_r',nl=4,every=2)
    robe(s,'earth',kz+.16,.205,r0=.142,res=(14,48),rag=.9,seed=8,name='pola',n=2,nc=6,legs=.7,kind='sleeve',ztop=.07); sode(s,'r','lacq_r',rows=4,w=.23,nl=5,cord='cord_o',edge='edge_r')
    belt(s,('rope','wrap_d'),.152,.124,knot='rope'); hc=skull(s,'skin_d'); mask(s,face_dead,hole_dead,'mask_dead',W=.078,H=.122,res=(46,40),cord=None,solid=.004); hair(s,hc,90,(-.1,PI+.1),(.10,.26),r=.0040,seg=6,bones=2)
    jingasa(s,'iron_r',R=.225,crest=False); rags_strip(s,'zb','hips',(.13,.10,hp+.05),.46,.13,'cloak_b',3); return finish(s,out)
def yari_(out):
    """Копейщик: рваное знамя за спиной, соломенный воротник, индиго, повязка на лбу."""
    s=Char('Yari',dict(leg=2.46,sho=.84,uarm=.90,seed=12)); hp,chz,shz,hz,kz=zz(s)
    legs(s,mat='indigo_d',wrap='indigo',splint='bamboo',sandal='straw',cord='rope',puff=.03,r=.122); torso(s,'indigo',.90); collar(s,'wrap_d',.95)
    arms(s,'skin_d','indigo','bamboo','rope',None,1.,.018,'nail',sl='indigo',L=.9,r1=.098,seed=9,rag=1.3,res=(20,30))
    cuirass(s,'lacq_b',rx=(.182,.184,.160,.146),ry=(.128,.130,.112,.104),rows=6,nl=16,cord='cord_n',edge='edge_r',every=2,button='iron'); tassets(s,P5,'lacq_b',rows=4,step=.052,h=.064,rx=.180,ry=.154,fl=.026,cord='cord_n',edge='edge_r',nl=4,every=2)
    robe(s,'indigo',kz+.08,.215,r0=.140,res=(14,48),rag=.8,seed=3,name='pola',n=2,nc=6,legs=.7,kind='sleeve',ztop=.07); belt(s,('rope','indigo'),.150,.122,knot='rope')
    hc=skull(s,'skin_d'); mask(s,face_dead,hole_dead,'mask_dead',W=.076,H=.126,res=(46,40),cord=None,solid=.004); hair(s,hc,190,(-.35,PI+.35),(.28,.52),crown=True,r=.0040,seg=7,front=(26,(.75,1.05),(.2,.36)))
    for i in range(2): s.tube([hc+A(math.cos(q)*(.092+.002*i),math.sin(q)*.110,.050+.014*i+.006*math.sin(q)) for q in np.linspace(0,TAU,30)],.011,'cord','head',6,flat=.5,us=5)
    rags_strip(s,'hb','head',hc+A(.02,.115,.05),.34,.035,'cord',5,d=(.1,.35,-1)); outer=s.collider(parts=[p for p in s.parts if p.mat in('indigo','lacq_b') and p.P[:,2].mean()>hp]); mino(s,outer,n=420,L=(.13,.24),skip=(-.35,.35),r=.0058,seg=5)
    b0=A(.03,.165,chz-.16); b1=A(.05,.235,hz+.86); s.tube([b0,(b0+b1)/2,b1],.0125,'bamboo','chest',8,us=3); s.tube([b1+A(0,0,-.03),b1+A(-.17,.02,-.02),b1+A(-.36,.03,-.03)],.008,'bamboo','chest',6)
    P=np.array([[b1+A(-.015-.34*u,.012+.035*math.sin(v*5+u*3)*v+.03*u*v,-.035-.80*v*(1-.02*u)) for u in np.linspace(0,1,16)] for v in np.linspace(0,1,30)]); tc=[.12,.5,.9]; ch=sheet_chain(s,'flag',P,tc,3,.03,'chest',kind='scarf'); w=gw(P,sheet_w(ch,30,16,tc,.03)); u=np.linspace(0,1,16); vv=np.linspace(0,1,30)[:,None]*np.ones((1,16)); uu=np.ones((30,1))*u[None]
    s.add(grid(cutcols(P,hemcut(u,.80,3,1.4)),holes=rags(.52,.55,uu,vv,5),uv=np.stack([uu,vv],-1)),'flag',w,solid=.002,flex=lambda q:.5*np.clip((b1[2]-q[:,2]),0,1)); return finish(s,out)
def hollow_(out):
    """Пустой доспех: в шлеме темнота и два угля, из щелей сыплет пепел."""
    s=Char('Hollow',dict(leg=2.30,sho=1.12,uarm=1.02,spine=.98,seed=13)); hp,chz,shz,hz,kz=zz(s)
    legs(s,mat='hakama_b',wrap='dark',splint='lacq_k',cord='cord_o',puff=.06,r=.165,sandal=None,foot_='lacq_k',nsp=6); torso(s,'dark',1.15)
    arms(s,'lacq_k','sleeve_in','lacq_k','cord_o','lacq_k',1.18,.020,'iron_r',sl='hakama_b',L=.8,r0=.088,r1=.116,seed=2,res=(20,30))
    cuirass(s,'lacq_k',rx=(.238,.244,.212,.186),ry=(.176,.180,.152,.136),rows=7,nl=20,cord='cord_o',edge='gold_d',every=2); tassets(s,P7,'lacq_k',rows=5,step=.060,h=.074,rx=.205,ry=.172,fl=.024,cord='cord_o',edge='gold_d',nl=5,every=2)
    for k in 'lr': sode(s,k,'lacq_k',rows=6,w=.36,step=.056,h=.070,nl=7,cord='cord_o',edge='gold_d',out=.075,every=2)
    belt(s,('rope','cord_o','rope'),.188,.154,.014); hc=skull(s,'dark',rx=.066,ry=.070,rz=.10,neck=.060)
    for x in(1,-1): e=hc+A(x*.034,-.078,.018); s.add(grid(np.array([ring((0,0,0),.0115*math.sin(a),.006*math.sin(a),12,z=.0062*math.cos(a)) for a in np.linspace(.1,3.04,7)])+e,True,True),'ember','head')
    kabuto(s,'lacq_k',1.16,horns='spear',rows=5,cord='cord_o',edge='gold_d',gold='gold_d',neck=1.25)
    P=[]; # нижняя личина: только челюсть
    for v in np.linspace(0,1,9): P.append([hc+A(math.sin(a)*(.088-.022*v),.012-math.cos(a)*(.108-.012*v)-.020*math.exp(-(a/.22)**2)*(1-v),-.030-.095*v+.018*abs(a)) for a in np.linspace(-1.25,1.25,24)])
    s.add(grid(np.array(P)[:,::-1],us=2),'lacq_k','head',solid=.005,bevel=.001); s.tube(np.array(P)[0],.004,'gold_d','head',6); it=[(np.array([hc+A(x*.012+.0,-.118,-.035),hc+A(x*.030,-.150,-.050),hc+A(x*.050,-.158,-.075-.01*j)]),lambda u:.0032*(1-.8*u)) for x in(1,-1) for j in range(14)]; s.tubes([(p+s.rng.normal(size=3)*.006,r) for p,r in it],'hair_w','head',3)
    cloak(s,None,'cloak_b',L=1.0,arc=150,holes=(.50,.55,.86),res=(26,54),r=(.150,.235,.29,.34,.40),name='cloak',seed=3); return finish(s,out,bulk=1.25,skirt=[.34,-.20])
def archer_(out):
    """Кукла-лучница: белое лицо без выражения, шарниры, длинные рукава, волосы до пояса."""
    s=Char('Archer',dict(leg=2.36,sho=.74,uarm=.84,spine=.84,seed=14)); hp,chz,shz,hz,kz=zz(s); hb=hp+.10
    for k in 'lr': foot(s,k,'tabi','geta_b',.90); shin(s,k,wrap='tabi',splint=None,top=kz-.03,cord='cord')
    thighs(s,'furi',.052); torso(s,'furi',.84); lapels(s,'shiro',.84,.034,lift=.003,wide=.05,x0=.054); lapels(s,'obi',.84,.040,lift=.010,wide=.085,x0=.064)
    for k in 'lr':
        kote(s,k,'doll_w',None); hand(s,k,'doll_w',.86,None); h=s.at('wrist.'+k); a=s.at('lowerarm.'+k); d=(h-a)/np.linalg.norm(h-a)
        for c,r in((a+d*.02,.050),(h-d*.01,.036)): s.add(grid(np.array([ring((0,0,0),r*math.sin(q),r*math.sin(q),16,z=r*math.cos(q)) for q in np.linspace(.05,PI-.05,9)])[::-1]+c,True,True),'doll_w','lowerarm.'+k)
        sleeve(s,k,'furi',L=1.,r0=.068,r1=.108,rag=.3,seed=4,droop=.42 if k=='l' else .30,chain=True,res=(24,40))
    robe(s,'furi',.055,.255,r0=.130,res=(34,76),rag=.35,seed=6,name='robe',n=4,nc=8,legs=.92,kind='train',amp=.8)
    for i in range(7): z=hb-.03+.027*i; r=1-.02*abs(i-3); s.tube([A(math.cos(q)*.134*r,.004+math.sin(q)*.108*r,z+.002*math.sin(q*5+i)) for q in np.linspace(0,TAU,36)],.0165,'obi','hips' if i<2 else 'spine',8,flat=.55,us=3)
    s.tube([A(math.cos(q)*.146,.004+math.sin(q)*.120,hb+.055) for q in np.linspace(0,TAU,36)],.006,'cord','spine',7,us=5)
    for x in(1,-1): rags_strip(s,'obi'+str(x),'hips',(x*.06,.135,hb+.06),.62,.12,'obi',x+2,n=3,kind='train',d=(x*.10,.10,-1))
    hc=skull(s,'doll_w',.072,.088,.110,.044); mask(s,face_doll,hole_doll,'mask_doll',W=.080,H=.122,res=(64,54),eye=(.39,.085),jaw=.34,cord=None,ember='ember_w'); hair(s,hc,420,(-.30,PI+.30),(.55,.86),crown=True,r=.0042,seg=9,front=(60,(.72,1.02),(.26,.46)),wave=.006,start=(.03,.07))
    haircap(s,hc,'hair'); s.tube([hc+A(-.05,.075,.085),hc+A(.13,.070,.115)],lambda q:.0045*(1.5-q),'gold','head',7)
    for i in range(3): p=hc+A(.12-.012*i,.068,.110-.004*i); n=s.chain('knz%d'%i,'head',[p,p+A(.004,-.004,-.10)],kind='cord')[0]; s.tube([p,p+A(.004,-.004,-.10)],.0022,'cord',{n:1},5); s.tube([p+A(.004,-.004,-.095),p+A(.004,-.004,-.115)],.009,'cord',{n:1},6)
    q0,q1=A(-.10,.14,chz+.24),A(.14,.17,hp-.02); s.tube([q0,q1],lambda q:.045-.008*q,'saya','chest',12,flat=.8); s.tubes([(np.array([q0+A(.012*i-.02,.01*(i%2),0),q0+(q0-q1)*.42+A(.016*i-.03,.012*(i%2),0)]),.0042) for i in range(5)],'shaft','chest',5)
    for i in range(5): e=q0+(q0-q1)*.40+A(.016*i-.03,.012*(i%2),0); d=(q0-q1)/np.linalg.norm(q0-q1); [s.add(grid(np.array([[e-d*.10,e-d*.10+A(math.cos(a)*.018,math.sin(a)*.018,0)],[e,e+A(math.cos(a)*.012,math.sin(a)*.012,0)]])),'feather','chest',fix=False) for a in(0,2.1,4.2)]
    return finish(s,out,thigh=.085)
# ---------- боссы
def guard_(out):
    """Страж врат: лунный месяц над маской демона, канат святилища через грудь, один огромный наплечник, плащ до пят."""
    s=Char('Guard',dict(leg=2.34,sho=1.10,uarm=.98,spine=.96,seed=15)); hp,chz,shz,hz,kz=zz(s)
    legs(s,mat='hakama_b',wrap='wrap_d',splint='iron_r',cord='rope',puff=.085,r=.178,res=(36,54),nsp=6); torso(s,'kimono',1.10); collar(s,'collar',1.12)
    arms(s,'glove','sleeve_in','iron_r','rope','lacq_g',1.14,sl='kimono',L=.9,r0=.086,r1=.122,seed=7,rag=1.3)
    cuirass(s,'lacq_g',rx=(.226,.232,.202,.178),ry=(.164,.168,.142,.128),rows=7,nl=22,cord='cord_w',edge='gold_d',every=2); tassets(s,P7,'lacq_g',rows=6,step=.058,h=.072,rx=.198,ry=.166,fl=.024,cord='cord_w',edge='gold_d',nl=5,every=2)
    robe(s,'kimono',kz-.05,.27,r0=.160,res=(20,64),rag=.7,seed=12,name='pola',n=2,nc=6,legs=.7,kind='sleeve',ztop=.07)
    sode(s,'r','lacq_g',rows=8,w=.40,step=.056,h=.070,nl=8,cord='cord_w',edge='gold_d',out=.080,every=2,tilt=.50); sode(s,'l','lacq_g',rows=3,w=.28,step=.050,h=.062,nl=5,cord='cord_w',edge='edge_r',out=.060,every=2)
    belt(s,('rope','wrap','rope'),.186,.150,.015,knot='rope',tails=((-.04,.42),(.03,.34))); hc=skull(s); mask(s,face_oni,hole_oni,'mask_oni',W=.094,H=.134,res=(84,72),jaw=.18,eye=(.42,.13),cord='cord_w'); [oni_horn(s,x,hc+A(x*.050,-.108,.100),(x*.10,-.55,.75),.085,.0130,'bone') for x in(1,-1)]
    for x in(1,-1): # клыки
        s.tube([hc+A(x*.026,-.140,-.082),hc+A(x*.027,-.152,-.064),hc+A(x*.030,-.150,-.040)],lambda q:.0065*(1-q)**.7+.0006,'bone','head',8); s.tube([hc+A(x*.012,-.146,-.058),hc+A(x*.012,-.150,-.078)],lambda q:.0050*(1-q)**.7+.0006,'bone','head',8)
    kabuto(s,'lacq_g',1.14,horns='moon',rows=5,cord='cord_w',edge='gold_d',gold='gold',neck=1.15); hair(s,hc,210,(.1,PI-.1),(.40,.72),r=.0046,mat='hair_w',seg=8,wave=.03)
    cloak(s,None,'cloak_r',L=1.30,holes=(.55,.62,.90),res=(38,76),r=(.150,.245,.34,.42,.52),seed=9,arc=200)
    q=np.linspace(0,1,70); cen=np.stack([lerp(-.20,.20,(1-np.cos(q*TAU))/2)*1.18,.004-np.sin(q*TAU)*.198,chz+.12+.20*np.cos(q*TAU)*-1+.02],-1)
    for k in range(3): ph=q*TAU*8+k*TAU/3; n=np.stack([np.cos(q*TAU)*0+np.sin(q*TAU)*.2,-np.sin(q*TAU),0*q],-1); n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-6; s.tube(cen+n*(np.cos(ph)*.018)[:,None]+A(0,0,1)*(np.sin(ph)*.018)[:,None],.021,'rope','chest',8,us=9)
    for i,j in enumerate((10,19,28)): shide(s,'sh%d'%i,'chest',cen[j]+A(0,-.040,-.03),.95)
    return finish(s,out,18,bulk=1.2,skirt=[.35,-.20])
def bride_(out):
    """Утонувшая невеста: белый убор под водой, лицо за мокрыми волосами, шлейф, рукава до колен."""
    s=Char('Bride',dict(leg=2.62,sho=.78,uarm=.94,spine=.88,seed=16)); hp,chz,shz,hz,kz=zz(s); hb=hp+.11
    for k in 'lr': foot(s,k,'tabi',None,.90); shin(s,k,wrap='shiro',splint=None,top=kz-.03)
    thighs(s,'shiro',.052); torso(s,'shiro',.86); lapels(s,'aka',.86,.034,lift=.003,wide=.045,x0=.052); lapels(s,'shiro',.86,.050,lift=.010,wide=.085,x0=.066)
    for k in 'lr': kote(s,k,'skin_w',None); hand(s,k,'skin_w',.92,None,.020,'nail'); sleeve(s,k,'aka',L=1.72,r0=.062,r1=.108,rag=.2,seed=3,droop=.52,res=(22,36),chain=False); sleeve(s,k,'shiro',L=1.62,r0=.072,r1=.130,rag=.7,seed=4,droop=.60,chain=True,res=(30,48))
    robe(s,'aka',.03,.255,r0=.128,res=(26,60),rag=.3,seed=5,name='under',n=3,nc=6,legs=.82,kind='train',amp=.6); robe(s,'shiro',.012,.36,r0=.140,train=.55,res=(48,104),rag=.8,seed=6,name='robe',n=5,nc=10,legs=.78,kind='train',amp=1.1)
    for i in range(8): z=hb-.045+.027*i; r=1-.02*abs(i-3); s.tube([A(math.cos(q)*.142*r,.004+math.sin(q)*.114*r,z+.002*math.sin(q*5+i)) for q in np.linspace(0,TAU,36)],.0165,'obi_w','hips' if i<2 else 'spine',8,flat=.55,us=3)
    s.tube([A(math.cos(q)*.156,.004+math.sin(q)*.128,hb+.05) for q in np.linspace(0,TAU,36)],.0065,'cord','spine',7,us=5)
    for j,x in enumerate((-.03,.02)): rags_strip(s,'cd%d'%j,'hips',(x,-.140,hb+.05),.60+.1*j,.022,'cord',j,n=3,d=(x*.4,-.10,-1))
    hc=skull(s,'skin_w',.072,.088,.110,.046); mask(s,face_doll,hole_doll,'mask_bride',W=.081,H=.126,res=(72,60),eye=(.39,.085),jaw=.36,cord=None,ember='ember_c')
    hair(s,hc,620,(-.55,PI+.55),(.80,1.25),r=.0050,seg=11,front=(150,(.42,1.0),(.42,.80)),wave=.014,bones=4,start=(.03,.07),out=(.008,.05))
    # ватабоси: мокрый свадебный капюшон
    P=[]; R,C=30,56
    for i in range(R):
        q=i/(R-1); row=[]
        for j in range(C):
            w=2*j/(C-1)-1; t=PI/2+w*PI*lerp(.86,.74,q); fr=ss(.35,1.,abs(w)); a=min(q/.52,1)*PI/2; rr=math.sin(a); dn=max(0,q-.52)/.48; f=.007*math.sin(w*23+q*5)*dn+.012*nz(math.cos(t)*3,math.sin(t)*3,q*4)
            row.append(hc+A(math.cos(t)*((.142+.026*dn-.020*fr*dn)*rr+f),.014+math.sin(t)*((.160+.022*dn)*rr+f)-.018*fr*rr,.168*math.cos(a)**.9+.035-(.215-.075*fr)*dn+.010*nz(w*4,q*3,2)))
        P.append(row)
    s.add(grid(np.array(P),us=2),'shiro',lambda Q:{'head':ss(hz-.10,hz+.02,Q[:,2]),'chest':1-ss(hz-.10,hz+.02,Q[:,2])},solid=.006,smooth=75)
    it=[] # водоросли
    for k in range(70):
        a=s.rng.uniform(-PI,PI); h=s.rng.uniform(shz-.02,shz+.10); p=A(math.cos(a)*.15,.01+math.sin(a)*.12,h); it.append((p,A(math.cos(a),math.sin(a),-.4),.0))
    strands(s,s.collider(parts=[p for p in s.parts if p.mat=='shiro']),it,lambda i:s.rng.uniform(.18,.60),'weed',lambda Q:{'chest':1-.6*ss(shz-.2,shz-.4,Q[:,2]),'hips':.6*ss(shz-.2,shz-.4,Q[:,2])},r=.0068,seg=8,grav=.5,flex=.15)
    return finish(s,out,18,thigh=.09)
def last_(out):
    """Тот, кто остался: тот же крой, что у героя, но обгоревший, без шляпы, волосы белые, маска цела."""
    s=Char('Last',dict(sho=.92,uarm=.90,leg=2.42,seed=17)); hp,chz,shz,hz,kz=zz(s); wz=hp+.075
    legs(s,mat='hakama_b',wrap='wrap_d',splint='lacq_k',cord='cord_w',puff=.075,r=.152,res=(38,54)); torso(s,'burnt'); collar(s,'ash'); 
    arms(s,'glove','sleeve_in','steel','cord_w','lacq_k',1.03,sl='burnt',r1=.110,seed=2,rag=1.8)
    cuirass(s,'lacq_k',rows=6,nl=22,every=2,cord='cord_w',edge='edge_b'); robe(s,'burnt',kz-.12,.26,r0=.150,res=(24,64),rag=1.0,seed=14,name='pola',n=2,nc=6,legs=.7,kind='sleeve',amp=.9,ztop=.075); tassets(s,P7,'lacq_k',rows=5,step=.053,h=.066,rx=.186,ry=.156,fl=.024,cord='cord_w',edge='edge_b',every=2)
    sode(s,'r','lacq_k',cord='cord_w',edge='edge_b',every=2); belt(s,('ash','cord_w','ash'),knot='cord_w',tails=((-.03,.36),(.02,.28)))
    hc=skull(s); mask(s,face_hero,lambda u,v:hole_hero(u,v,False),'mask_last',res=(96,80),cord='cord_w'); hair(s,hc,640,(-.75,PI+.75),(.50,.98),crown=True,r=.0044,seg=11,mat='hair_w',front=(110,(.62,1.05),(.28,.60)),wave=.030,bones=4,start=(.03,.07),out=(.012,.21))
    haircap(s,hc,'hair_w')
    cloak(s,None,'cloak_e',L=1.42,holes=(.42,.50,.92),res=(48,92),r=(.118,.200,.285,.40,.54),seed=21,arc=205,n=5); neckscarf(s,'ash',seed=3); scarf_tail(s,'scarfa',(-.075,.095,hz-.055),1.25,.17,0,mat='ash',direc=(-.60,.62),drop=.30); scarf_tail(s,'scarfb',(-.045,.105,hz-.065),.95,.13,1,n=5,mat='ash',direc=(-.45,.72),drop=.45)
    sa0,sa1=A(.158,-.225,wz+.045),A(.250,.545,wz-.225); q=np.linspace(0,1,20); sa=sa0+(sa1-sa0)*q[:,None]+np.stack([0*q,0*q,.055*np.sin(q*PI)],-1); s.tube(sa,lambda q:.0195-.0035*q,'saya','hips',14,flat=.72,us=2)
    return finish(s,out,18,skirt=[.31,-.20])
# ---------- живые
def orin_(out):
    """О-Рин: повязка на глазах, седой узел волос, выцветшая шаль, бива на коленях."""
    s=Char('Orin',dict(leg=2.05,sho=.74,uarm=.84,spine=.84,seed=18)); hp,chz,shz,hz,kz=zz(s); hb=hp+.10
    for k in 'lr': foot(s,k,'tabi','straw',.90); shin(s,k,wrap='tabi',splint=None,top=kz-.03)
    thighs(s,'tabi',.066); torso(s,'plum',.90); lapels(s,'ash',.90,.044,lift=.005)
    for k in 'lr': kote(s,k,'skin',None); hand(s,k,'skin',.86,None); sleeve(s,k,'plum',L=1.7,r0=.074,r1=.112,rag=.4,seed=4,droop=.12)
    robe(s,'plum',.06,.25,r0=.138,res=(32,72),rag=.4,seed=6,n=4,nc=8,legs=.75,kind='train',amp=.9)
    for i in range(4): s.tube([A(math.cos(q)*.146,.004+math.sin(q)*.120,hb-.01+.026*i) for q in np.linspace(0,TAU,36)],.0165,'wrap_d','hips' if i<2 else 'spine',8,flat=.55,us=3)
    hc=skull(s,'skin',.074,.090,.112,.044); pt=mask(s,face_old,lambda u,v:np.ones_like(u),'mask_orin',W=.079,H=.120,res=(64,56),jaw=.32,cord=None,eyes=False,solid=.004)
    haircap(s,hc,'hair_g',front=1.10,ry=.122,rz=.134); hair(s,hc,170,(-.35,PI+.35),(.05,.13),chain=False,crown=True,r=.0036,mat='hair_g',seg=5,out=(.004,.004),start=(.05,.11),front=(30,(.80,1.1),(.10,.2)))
    s.add(grid(np.array([ring((0,0,0),.048*math.sin(q),.044*math.sin(q),18,z=.042*math.cos(q)) for q in np.linspace(.05,3.09,9)])[::-1]+hc+A(0,.100,.045),True,True),'hair_g','head'); s.tube([hc+A(-.10,.10,.05),hc+A(.10,.095,.065)],.0038,'shaft','head',6)
    P=[] # повязка
    for v in np.linspace(-.04,.30,6):
        f=[pt(np.array(u),np.array(v+.02*math.sin(u*5)))+A(0,-.0065+.002*math.sin(u*9+v*30),0) for u in np.linspace(-.97,.97,22)]; z=hc[2]-.006+.120*v; P.append(f+[hc*A(1,1,0)+A(math.cos(t)*(.090+.002*math.sin(t*7+z*60)),.004+math.sin(t)*(.112+.003*math.sin(t*5+z*90)),z+.012*math.sin(t)) for t in np.linspace(-.15,PI+.15,20)]+[f[0]])
    s.add(grid(np.array(P),us=3),'ash','head',solid=.003); rags_strip(s,'pv','head',hc+A(.02,.118,.02),.26,.036,'ash',2,d=(.1,.12,-1)); neckscarf(s,'shawl',n=3,r=.030,seed=5)
    c=cloak(s,None,'shawl',L=.58,arc=230,holes=(.60,.66,.90),res=(20,60),r=(.110,.190,.245,.30,.34),name='shawl',n=3,seed=5); return finish(s,out,thigh=.09)
def gendzo_(out):
    """Гэндзо: широкие плечи, голая рука, кожаный фартук, борода, повязка."""
    s=Char('Gendzo',dict(leg=2.20,sho=1.06,uarm=.94,spine=.94,seed=19)); hp,chz,shz,hz,kz=zz(s)
    legs(s,mat='indigo_d',wrap='wrap_d',splint=None,sandal='straw',cord='rope',puff=.05,r=.150); torso(s,'indigo',1.14); lapels(s,'wrap_d',1.14,.046,lift=.004)
    for k in 'lr': kote(s,k,'skin',None); hand(s,k,'skin',1.14,None); sleeve(s,k,'indigo',L=.55,r0=.088,r1=.098,rag=.5,seed=5,res=(20,34)); h=s.at('wrist.'+k); a=s.at('lowerarm.'+k); d=h-a; s.tubes([(np.array([a+d*(.55+.10*i)+(lambda v,w:v*math.cos(q)*.043+w*math.sin(q)*.043)(np.cross(d,A(0,1,0))/np.linalg.norm(np.cross(d,A(0,1,0))),A(0,1,0)) for q in np.linspace(0,TAU,20)]),.009) for i in range(5)],'wrap_d','lowerarm.'+k,6)
    P=[] # фартук
    for q in np.linspace(0,1,16):
        z=lerp(chz+.10,kz-.04,q); w=interp(q,[0,.25,.5,1],[.10,.17,.20,.22]); P.append([A(x*w,.004-interp(q,[0,.25,.5,1],[.148,.152,.170,.215])*math.sqrt(max(0,1-(x*w/.30)**2))-.010*nz(x*3,q*4,1),z) for x in np.linspace(-1,1,14)])
    P=np.array(P); tc=[.2,.8]; hipk=.40; ch=[s.chain('ap%d'%i,'hips',[P[8,j],P[12,j],P[15,j]],kind='plate') for i,j in enumerate((3,10))]
    def wa(Q): z=Q[:,2]; t=tw(s)(Q); m=ss(hp+.02,hp-.12,z); l=ss(-.08,.08,Q[:,0]); m2=ss(hp-.25,hp-.36,z); o={k:v*(1-m) for k,v in t.items()}; o[ch[1][0]]=m*l*(1-m2); o[ch[0][0]]=m*(1-l)*(1-m2); o[ch[1][1]]=m*l*m2; o[ch[0][1]]=m*(1-l)*m2; return o
    s.add(grid(P[:,::-1],us=2),'apron',wa,solid=.006,smooth=70); s.tubes([(np.array([A(x*.095,-.146,chz+.10),A(x*.085,-.08,shz+.075),A(x*.06,.05,shz+.085),A(0,.115,chz+.12)]),.009) for x in(1,-1)],'apron','chest',6,flat=.4)
    belt(s,('rope','wrap_d'),.186,.156,.013,knot=None); s.tube([A(.20,-.10,hp+.06),A(.235,-.10,hp-.20)],.012,'shaft_old','hips',8); s.add(grid(np.array([[A(.21+x,-.10+y*.026,hp+.07+z*.022) for y,z in((-1,-1),(1,-1),(1,1),(-1,1))] for x in(-.055,.055)]),True,True),'iron','hips')
    hc=skull(s,'skin',.080,.094,.114,.062); mask(s,face_man,hole_man,'mask_gen',W=.086,H=.126,res=(84,72),jaw=.24,cord=None,ember='eye',solid=.004,eye=(.40,.095))
    haircap(s,hc,'hair',front=1.05,ry=.122,rz=.134); hair(s,hc,130,(-.1,PI+.1),(.05,.12),chain=False,crown=True,r=.0044,seg=5,out=(.006,.010),start=(.03,.10))
    it=[]
    for k in range(260): a=s.rng.uniform(-1.05,1.05); z=-.052-.055*(1-abs(a)/1.05)*s.rng.random()-.0; p=hc+A(math.sin(a)*.074,-.010-math.cos(a)*.094,z); L=s.rng.uniform(.05,.12)*(1-.4*abs(a)); it.append((np.array([p,p+A(math.sin(a)*.012,-.016,-L*.5),p+A(math.sin(a)*.004,-.012,-L)]),lambda u:.0042*(1-.8*u)))
    s.tubes(it,'hair_g','head',3,flat=.6); [s.tube([hc+A(math.cos(q)*.095,.006+math.sin(q)*.114,.060+.013*i+.008*math.sin(q)) for q in np.linspace(0,TAU,30)],.0105,'ash','head',6,flat=.5,us=5) for i in range(3)]
    return finish(s,out,bulk=1.15)
def suzu_(out):
    """Судзу: красное кимоно, лисья маска, короткая стрижка, бубенец на поясе."""
    s=Char('Suzu',dict(leg=1.42,thigh=.60,sho=.56,uarm=.56,larm=.80,spine=.62,neck=.74,seed=20)); hp,chz,shz,hz,kz=zz(s); hb=hp+.06
    for k in 'lr': foot(s,k,'tabi','straw',.66); shin(s,k,wrap='skin',splint=None,top=kz-.03)
    s.parts=[p for p in s.parts]; thighs(s,'skin',.048); torso(s,'suzu_k',.70); lapels(s,'shiro',.70,.034,lift=.003,wide=.04,x0=.046,zb=hb+.07)
    for k in 'lr': kote(s,k,'skin',None); hand(s,k,'skin',.66,None); sleeve(s,k,'suzu_k',L=1.7,r0=.056,r1=.086,rag=0,seed=4,droop=.16,res=(20,36))
    robe(s,'suzu_k',kz-.12,.185,r0=.108,res=(24,56),rag=0,seed=6,n=3,nc=6,legs=.6,kind='train',amp=.55,ztop=.07)
    for i in range(4): s.tube([A(math.cos(q)*.108,.004+math.sin(q)*.092,hb-.01+.024*i) for q in np.linspace(0,TAU,30)],.0150,'obi','hips' if i<2 else 'spine',8,flat=.55,us=3)
    for x in(1,-1): P=np.array([[A(x*(.02+.10*u),.105+.03*math.sin(u*PI)+.012*v,hb+.03+.045*v*(.4+u)) for v in np.linspace(-1,1,6)] for u in np.linspace(0,1,8)]); s.add(grid(P),'obi','spine',solid=.008)
    bc=A(.085,-.075,hb-.075); n=s.chain('bell','hips',[bc+A(0,.0,.07),bc+A(0,0,-.02)],kind='cord')[0]; s.tube([bc+A(0,.0,.075),bc+A(0,0,.02)],.0035,'cord',{n:1},6); s.add(grid(np.array([ring((0,0,0),.020*math.sin(q),.020*math.sin(q),18,z=.020*math.cos(q)) for q in np.linspace(.06,PI-.06,11)])[::-1]+bc,True,True),'gold',{n:1})
    hc=skull(s,'skin',.078,.092,.108,.036); mask(s,face_fox,hole_fox,'mask_suzu',W=.082,H=.112,res=(72,60),eye=(.42,.10),jaw=.50,cord='cord',eyes=False); cone_ears(s,'doll_w',hc)
    haircap(s,hc,'hair'); hair(s,hc,330,(-.62,PI+.62),(.14,.20),chain=False,crown=True,r=.0050,seg=6,out=(.010,.014),start=(.03,.09),wave=.003)
    return finish(s,out,thigh=.07,bulk=.75)
def face_old(u,v):
    a=np.abs(u); g=gs; y=.056*a**2.4+.030*np.maximum(0,v)**3+.014*np.maximum(0,-v)**4; y-=.018*g(u,.075+.03*ss(0,.14,-v))*(1-ss(-.10,.34,v))*ss(-.18,-.11,v); y+=.010*g(v-.12,.09)*g(a-.41,.19); y-=.010*g(v+.10,.10)*g(a-.55,.18); y+=.012*g(a-.60,.16)*g(v+.42,.2); y-=.006*g(v+.44,.05)*g(u,.20); y-=.010*g(v+.80,.13)*g(u,.24); y+=.004*g(a-.28-.40*np.maximum(0,-v-.12),.03)*(v<-.12)*(v>-.6); y-=.0022*np.sin(v*46+a*3)*g(v-.60,.22)*g(u,.6); y-=.0020*np.sin(v*60+a*22)*g(a-.62,.2)*g(v+.05,.35); return y
def face_man(u,v):
    a=np.abs(u); g=gs; y=.054*a**2.3+.030*np.maximum(0,v)**3+.010*np.maximum(0,-v)**4; y-=.028*g(u,.090+.05*ss(0,.14,-v))*(1-ss(-.05,.34,v))*ss(-.19,-.12,v); y-=.014*g(v-.26-.06*a,.06)*(1-ss(.70,1.,a)); y+=.016*g(v-.10,.075)*g(a-.41,.18); y-=.010*g(v+.12,.10)*g(a-.55,.18); y-=.008*g(v+.42,.06)*g(u,.22); y-=.012*g(v+.82,.13)*g(u,.28); y-=.002*np.sin(v*40)*g(v-.55,.16)*g(u,.5); return y
def hole_man(u,v): a=np.abs(u); return (np.hypot((a-.40)/.150,(v-.095)/.036)-1)*.036
def face_fox(u,v): a=np.abs(u); g=gs; y=.050*a**2.1+.028*np.maximum(0,v)**3; y-=.050*g(u,.17)*g(v+.36,.26); y-=.006*g(v+.28,.05)*g(u,.05); y+=.008*g(v-.10-.25*(a-.42),.07)*g(a-.42,.18); return y
def hole_fox(u,v): a=np.abs(u); return (np.hypot((a-.42)/.20,(v-.10-.42*(a-.42)-.4*(a-.42)**2)/.036)-1)*.036
if __name__=='__main__': globals()[sys.argv[1]+'_'](sys.argv[2])
