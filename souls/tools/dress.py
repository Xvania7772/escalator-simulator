# Убранство зон. Выполняется внутри world.py.
SHADE=[]; RED=np.zeros(d.shape); OBJN=set()
def obj(t,x,y,yaw=0,z=None,**kw): OBJ.append(dict(t=t,x=round(float(x),3),y=round(float(y),3),z=round(float(ht(x,y) if z is None else z),3),yaw=round(float(yaw),3),**kw))
def redden(x,y,r,a=1.): RED[:]=np.maximum(RED,a*(1-ss(r*.35,r,np.hypot(GX-x,GY-y)))*(.35+.9*fbm(GX*.5,GY*.5,12)))
def tree(n,x,y,s=1.,far=None,yaw=None):
    SHADE.append((x,y,1.1*s)); put(n,x,y,rng.random()*TAU if yaw is None else yaw,s,dz=-.12,tx=rng.normal()*.025,ty=rng.normal()*.025)
def side(n,s,o,yawoff=0): # точка сбоку тропы n на длине s с отступом o
    c=PATHS[n]['c']; L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(c[:,:2],axis=0),axis=1))]); i=min(int(np.searchsorted(L,s)),len(c)-1); a=tang(c,i); return c[i][0]-math.sin(a)*o,c[i][1]+math.cos(a)*o,a
def plen(n): c=PATHS[n]['c']; return float(np.linalg.norm(np.diff(c[:,:2],axis=0),axis=1).sum())
# ===== Зона 2: тории
k=0
for n in('z2a','z2b','z2c'):
    s=1.0
    while s<plen(n)-1.0:
        x,y,a=side(n,s,0)
        gap=in_area(x,y,-.4) or (n=='z2b' and 17<s<27) or (n=='z2c' and 21<s<27)
        if not gap:
            c=PATHS[n]['c']; z=float(ht(x,y)); kind='torii0' if k%4==0 else 'torii1'; tilt=rng.normal()*.012
            if (n,int(s))in(('z2b',12),('z2c',19)): kind='torii2'
            put(kind,x,y,a-PI/2+rng.normal()*.02,rng.uniform(.97,1.03),z=z-.10,tx=rng.normal()*.010,ty=tilt); SHADE.append((x-math.sin(a)*1.85,y+math.cos(a)*1.85,.55)); SHADE.append((x+math.sin(a)*1.85,y-math.cos(a)*1.85,.55))
            if s<1.5 and n=='z2a': put('shimenawa',x,y,a-PI/2,z=z-.10)
            k+=1
        s+=2.5
# большие одиночные тории: вход, ворота
put('torii0',1.4,9,-.18,1.12); put('shimenawa',1.4,9,-.18,1.12)
# ===== Зона 1: кладбище
gr=['grave0','grave1','grave2','grave3']
for r in range(6): # ряды могил
    for c in range(9):
        x=-1+c*2.55+rng.normal()*.22; y=53.5+r*4.1+rng.normal()*.25
        if math.hypot(x-10,y-64)>13.2 or rng.random()<.13: continue
        if min(np.hypot(PATHS[q]['c'][:,0]-x,PATHS[q]['c'][:,1]-y).min() for q in('z1a','z1b'))<2.0: continue
        put('gorinto' if rng.random()<.07 else gr[rng.integers(4)],x,y,PI+rng.normal()*.10 if r%2 else rng.normal()*.10,rng.uniform(.85,1.2),tx=rng.normal()*.05,ty=rng.normal()*.06,dz=-.04); SHADE.append((x,y,.6))
        if rng.random()<.22: put('sotoba',x+rng.normal()*.2,y+.55,rng.normal()*.1,rng.uniform(.8,1.),col=False)
        if rng.random()<.38: put('higan%d'%rng.integers(2),x+rng.normal()*.6,y-.7+rng.normal()*.3,rng.random()*TAU,rng.uniform(.8,1.2))
        if rng.random()<.16: put('candles',x+rng.normal()*.1,y-.62,rng.random()*TAU); lamp(x,y-.62,ht(x,y)+.35,.35,3.2)
for n,ss_ in(('z1a',np.arange(3,56,2.3)),('z1b',np.arange(8,24,2.6))): # могилы вдоль тропы
    for s in ss_:
        for sd in(-1,1):
            if rng.random()<.46: continue
            x,y,a=side(n,s+rng.normal()*.5,sd*rng.uniform(3.0,4.6))
            if in_area(x,y,.2) or not free(x,y,.6): continue
            put(gr[rng.integers(4)] if rng.random()<.8 else 'gorinto',x,y,a+(PI if sd>0 else 0)+rng.normal()*.15,rng.uniform(.8,1.25),tx=rng.normal()*.08,ty=rng.normal()*.09,dz=-.08); SHADE.append((x,y,.6))
for s,o,l in((5,2.3,1),(13,-2.3,1),(21,2.3,0),(29,-2.35,1),(38,2.3,1),(46,-2.3,0)): x,y,a=side('z1a',s,o); lantern(x,y,a,l)
for s,o,l in((14,2.4,1),(22,-2.4,1)): x,y,a=side('z1b',s,o); lantern(x,y,a,l)
for i in range(6): x,y,a=side('z1a',16.5+i*.85,-2.9); put('jizo',x,y,a+PI/2+rng.normal()*.1,rng.uniform(.82,1.05),ty=rng.normal()*.04)
x,y,a=side('z1a',18.6,-2.2); put('candles',x,y,0); lamp(x,y,ht(x,y)+.4,.55,4)
for s in(-6,-3.9): put('fence',s,-8.6,rng.normal()*.03)
for x in(3.4,5.5): put('fence',x,-8.3,rng.normal()*.05)
tree('deadtree',-6.2,1.5,1.2); tree('deadtree',19.5,55.5,1.05); tree('maple1',24.5,63,1.1); redden(24.5,63,6)
for q in((-2.6,-6.6),(2.9,-1.2),(-3.4,1.9),(-2.4,3.5),(2.6,-5.4)): put(gr[rng.integers(4)],q[0],q[1],rng.normal()*.3+(PI if q[1]>0 else 0),rng.uniform(.85,1.1),tx=rng.normal()*.09,ty=rng.normal()*.09)
# могила Судзу: маленькая, ухоженная, в стороне
# ===== Зона 2: лес
for n,L in(('z2a',[(1.2,2.55,1),(1.2,-2.55,1),(14,2.6,1),(24,-2.6,1)]),('z2b',[(7,2.6,1),(18,2.7,0),(26,-2.7,1),(38,2.6,1),(48,-2.6,1)]),('z2c',[(8,-2.6,1),(18,2.6,0),(28,-2.6,1),(38,2.6,1)]),('z2d',[(8,2.6,1),(16,-2.6,1)]),('scA',[(6,2.1,1),(22,-2.1,1),(38,2.1,1)])):
    for s,o,l in L: x,y,a=side(n,s,o); lantern(x,y,a,l)
for q in((31.5,81,1,1.),(41,82,3,.9),(38,94,0,1.1),(50,106,1,1.2),(38,111,2,1.1),(28,126,1,1.1),(14,121,3,.9),(-5,98,1,1.1),(-24,112,3,.95),(-12,131,1,1.),(-16,150,3,1.),(-1,146,2,1.2),(20,162,3,1.),(-4,164,1,1.2),(23,180,1,1.),(-6,181,3,.9),(66,113,1,1.)): tree('maple%d'%q[2],q[0],q[1],q[3]); redden(q[0],q[1],7.5)
for n in('z2a','z2b','z2c','z2d'):
    c=PATHS[n]['c']
    for i in range(0,len(c),18): redden(c[i][0],c[i][1],4.5,.75)
for i,(x,y) in enumerate(((59.5,121.5),(61,123.2),(63,124),(65.2,123.8))): put('jizo',x,y,PI*.0+(-.9+.5*i)*-1+PI*0,rng.uniform(.9,1.05))
put('candles',63.3,122.4,0); lamp(63.3,122.4,13.5,.6,5)
for x,y,s in((32.2,76.3,1.5),(31.6,77.6,1.3),(38.4,77.2,1.5),(39.2,78.8,1.35),(31.9,75.0,1.2),(38.0,75.6,1.25),(40.2,77.4,1.5),(33.0,80.6,1.2),(30.6,76.4,1.5),(40.6,80.4,1.3)): put('m:fern_02_%d'%rng.integers(4),x,y,rng.random()*TAU,s*rng.uniform(1.0,1.3),col=False)
r7=np.random.default_rng(77) # подножие большой лестницы: камни и папоротник прячут голый склон
for x,y,q in((32.4,81.6,1.),(31.6,84.0,1.2),(32.9,86.2,.9),(39.3,82.0,1.),(40.8,84.2,1.2),(38.9,86.6,.9),(30.2,78.6,1.),(41.9,78.4,1.1)):
    put('m:rock_moss_set_02_%d'%r7.integers(7),x,y,r7.random()*6,q*r7.uniform(.7,1.05),dz=-.12,col=False)
    for k in range(5): put('m:fern_02_%d'%r7.integers(4),x+r7.normal()*.8,y+r7.normal()*.9,r7.random()*6,r7.uniform(.9,1.5),col=False)
# площадка Стража
for sx in(-1,1):
    put('twall',8+sx*4.35,184.8,0,z=35-.05); put('twall',8+sx*7.35,184.8,0,z=35-.05); put('twall',8+sx*10.35,184.6,sx*.06,z=35-.05)
    lantern(8+sx*4.6,181.6,0,1,'lantern0',1.3); lantern(8+sx*11.4,171,PI/2,1,'lantern1',1.); lantern(8+sx*8.6,162.3,0,1,'lantern0')
    put('banner',8+sx*6.3,182.6,0,z=35); put('banner',8+sx*11.8,177.5,0 if sx>0 else PI,z=35)
put('gate',8,185.2,0,z=35.0); obj('door2',8,185.2,0,z=35.0,id='gate2',kind='gate'); redden(8,171,17,.55)
ROOF=[[-6,437.5,0,9.2,6.7,67.6],[0,515,0,6.6,6.3,84.9+6.5],[8,185.2,0,3.2,2.0,38.6]] # под крышей ни дождя, ни снега
# ===== Зона 3: деревня
def house(n,x,y,yaw,z):
    put(n,x,y,yaw,z=z); SHADE.append((x,y,4.2)); ROOF.append([x,y,yaw,{'house1':4.7}.get(n,3.8 if n!='house2' else 3.0),3.0,z+3.1])
    if n!='smithy': lamp(x,y,z+2.0,1.0,6.5,'lamp',1,.25)
    if n!='smithy': L={'house0':6.4,'house1':8.,'house2':4.8}[n]; COL.append(['b',x+.5*math.sin(yaw),y-.5*math.cos(yaw),z+.225,L,5.9,.25,yaw])
house('house0',14.5,240,PI/2*0-.12,29.42); house('house1',-1,259.5,.10,29.40); house('house2',28.3,258.5,PI/2+.06,29.45); house('smithy',-25,238.5,PI/2+.0,29.90); house('house2',-21.5,262,-PI/2*0+.2,29.4); house('house0',26,237,PI/2+.15,29.38); house('house1',14,286.8,.05,29.42)
for q in((10,268.5),): pass
def pier(a,b,h=29.74): # мостки от a до b
    a=np.array(a,float);b=np.array(b,float); v=b-a; L=np.linalg.norm(v); yaw=math.atan2(v[1],v[0])-PI/2; n=max(1,round(L/4)); st=L/n
    for i in range(n): p=a+v*(i+.5)/n; put('pier4',p[0],p[1],yaw,z=h,sc=(1,st/4,1)); 
    m=(a+b)/2; COL.append(['b',m[0],m[1],h-.10,2.0,L+.1,.26,yaw]); 
pier((0,229),(0,246)); pier((0,246),(-6.5,249.5)); pier((1.,240.5),(8.5,236.2)); pier((-7,240),(-17,238.6)); pier((-.9,240),(-7,240)); pier((1,247),(12,248.5)); pier((12,248.5),(24,250)); pier((24,250),(24,260)); pier((24,262),(24,283)); pier((22.5,284),(8,283.2)); pier((8,283.2),(-15,285.3)); pier((-1.,284.6),(0,290.2)); pier((-9,263.5),(-9,268.6)); pier((-11,254),(-9,263.5))
obj('bridge',-9,280.6,PI,z=29.74,id='gateB'); put('winch',-10.8,281.8,PI/2,z=29.74); COL.append(['b',-9,282.2,29.64,3.6,3.4,.26,0]); INS.append([kid('pier4'),-9,282.6,29.74,PI/2,0,0,1,.95,1,.4,0])
for q in((1.4,233),(-1.4,243),(6,247),(18,250.6),(22.6,255),(22.6,266),(25.4,277),(17,284.9),(3,282.4),(-6,286),(-12,239),(-10.2,266),(-6.5,280.2)): z=29.74; put('polelamp',q[0],q[1],rng.random()*TAU,z=z); y_=INS[-1][4]; lamp(q[0]+.55*math.sin(y_),q[1]-.55*math.cos(y_),z+1.97,.9,7,'lamp')
for q in((6,230,.4,.0),(-8,232.6,2.2,.06),(20,246,1.2,0),(31,251,.2,.5),(-28,252,1.9,.03),(6,263.6,.9,0),(-15,268,1.4,-.05),(30,287,.5,.0),(-5,275.5,1.2,.1),(12,274,.3,.35)): put('boat',q[0],q[1],q[2],z=WATER-.12,tx=q[3],ty=rng.normal()*.03,col=q[1]<270 or q[1]>281)
for q in((5.5,242.5,.2),(19,243.8,1.3),(-14,257,.6),(7,253.5,1.1),(-29,245,2),(31,281.8,.3)): put('rack',q[0],q[1],q[2],z=29.6)
for q in((10.5,233.9,1.0),(-28.8,229.3,.9),(30,268,.95)): put('torii2' if q[0]>11 else 'torii1',q[0],q[1],rng.random()*3,q[2],z=28.6,tx=rng.normal()*.08,ty=rng.normal()*.07)
for i in range(40): x=rng.uniform(-31,33); y=rng.choice([rng.uniform(228,269),rng.uniform(282,291)]); (free(x,y,.4) and put('stake',x,y,rng.random()*6,rng.uniform(.8,1.2),z=29.3,tx=rng.normal()*.1,ty=rng.normal()*.1,col=False))
for q in((3.2,226,),(-3.4,226.6)): lantern(q[0],q[1],0,1)
put('anvil',-21.2,238.2,.3); put('forge',-26.8,241.6,PI/2,z=29.96); put('swordrack',-27.6,236.2,PI/2,z=29.96); lamp(-26.6,241.6,31.0,1.7,9,'fire'); 
for q in((-20.4,241,0),(-19.9,240.2,1)): put('m:wooden_barrels_01_%d'%q[2],q[0],q[1],rng.random()*6,z=29.86); COL.append(['c',q[0],q[1],29.86,.38,1]); BLOCK.append((q[0],q[1],.4))
for q in((16.6,241.2,0),(15.9,238.6,2),(-3.5,260.5,1),(1.8,261,3),(29.1,260,0),(-22.6,263,1),(27,238.6,1),(17.6,288,0)): put('m:wooden_barrels_01_%d'%q[2],q[0],q[1],rng.random()*6,z=29.78); (q[2]<2 and COL.append(['c',q[0],q[1],29.8,.38,1]))
for q in((13.6,241.5),(-1.2,261.4),(27.1,257),(-21,263.3)): put('altar',q[0],q[1],0 if q[0]<20 else PI/2,z=29.80 if q[0]<20 else 29.8); lamp(q[0],q[1],30.7,.5,4.5)
# пруд невесты
for i in range(16):
    a=i/16*TAU+.1; 
    if abs(math.sin(a))>.93: continue
    x,y=math.cos(a)*15.6,308.5+math.sin(a)*15.6; put('polelamp',x,y,a+PI/2+PI,z=29.75); lamp(x-math.cos(a)*.55,y-math.sin(a)*.55,31.7,1.05,8.5,'bride')
put('torii0',0,293.6,0,1.15,z=29.75); put('shimenawa',0,293.6,0,1.15,z=29.75); put('torii2',-8.6,315.5,.7,1.1,z=28.4,tx=.10,ty=.12); put('torii1',10.4,303,-1.,1.,z=28.2,tx=-.12,ty=.06)
tree('maple1',-14.5,322,1.4); tree('deadtree',15.4,321.5,1.5); tree('maple3',19,309.5,1.1)
# ===== Зона 4: снег
for s,o,l in((7,2.6,1),(17,-2.6,1),(29,2.6,1),(40,-2.6,1),(52,2.6,1),(66,-2.6,1),(80,2.6,1),(93,-2.6,1)): x,y,a=side('z4a',s,o); lantern(x,y,a,l)
for s,o in((5,2.6),(14,-2.6),(24,2.6),(34,-2.6),(44,2.6)): x,y,a=side('z4b',s,o); lantern(x,y,a,1)
for s in(1,22,45,70): x,y,a=side('z4a',s,0); put('torii0' if s<30 else 'torii1',x,y,a-PI/2,1.0,dz=-.1)
put('tgate',-6,408.4,0,z=62.75,dz=-.05); 
for sx in(-1,1):
    for i in range(4): put('twall',-6+sx*(4.5+3*i),408.5+[0,.2,1.1,2.8][i],sx*[0,.12,.32,.62][i],z=62.75)
for q in((-13,414.6),(1,414.6),(-15.5,424),(3.6,424.5)): lantern(q[0],q[1],0,1,'lantern0',1.2)
put('hall',-6,437.5,0,z=62.95); SHADE.append((-6,437,7)); put('incense',-6,421.5,0); lamp(-6,421.5,64.4,.5,4)
for x in(-10,-2): put('altar',x,440.2,0,z=64.05)
lamp(-10,439.6,65.,.8,6); lamp(-2,439.6,65.,.8,6); lamp(-6,435,66.6,2.6,14)
for q in((-19,416,1,1.2),(7.5,415,1,1.25),(-20.5,430,3,1.2),(9.5,427,2,1.3),(20,443,1,1.1),(4,449,1,1.),(-8,462,3,1.2),(8,470,1,1.1),(25,340,1,1.),(9,350,3,1.),(0,372,1,1.2),(-8,391,3,1.1)): tree('maple%d'%q[2],q[0],q[1],q[3]); redden(q[0],q[1],6,.8)
# вершина
put('belltower',0,515,0,2.0,z=84.9); SHADE.append((0,515,8)); obj('bell',0,515,0,z=84.9)
for q in((-15,491,1,1.35),(15.5,493,1,1.4),(-19.5,507,3,1.3),(19.5,506,3,1.35)): tree('maple%d'%q[2],q[0],q[1],q[3]); redden(q[0],q[1],8,.9)
for q in((-5,482,1),(5,482,1),(-13,503,1),(13,503,1),(-8.6,509.6,1),(8.6,509.6,1)): lantern(q[0],q[1],0,q[2],'lantern0',1.25)
for a in np.arange(-1.15,4.4,.42):
    x,y=math.cos(a)*20.4,500+math.sin(a)*20.4
    if y>506 and abs(x)<9: continue
    if y>482: put('banner',x,y,rng.random()*.6-.3,rng.uniform(.8,1.1),col=False)
redden(0,500,24,.35)
# ===== Растительность
def steep(x,y): return math.hypot(float(ht(x+.5,y)-ht(x-.5,y)),float(ht(x,y+.5)-ht(x,y-.5))) # уклон: на отвесе ничего не растёт
def scat(n,cond,mn,seed=0): # пуассоновское рассеивание
    r=np.random.default_rng(seed+100); P=np.c_[r.uniform(X0+3,X0+NX*S-3,n),r.uniform(Y0+3,Y0+NY*S-3,n)]; k=cond(P[:,0],P[:,1]); P=P[k]; o=[];cell={}
    for p in P:
        i,j=int(p[0]/mn),int(p[1]/mn)
        if any((p[0]-q[0])**2+(p[1]-q[1])**2<mn*mn for a in(-1,0,1) for b in(-1,0,1) for q in cell.get((i+a,j+b),())): continue
        cell.setdefault((i,j),[]).append(p); o.append(p)
    return np.array(o)
slope=np.hypot(*np.gradient(H,S)); sl=lambda x,y:map_coordinates(slope,[(y-Y0)/S,(x-X0)/S],order=1)
z1=lambda y:y<76; vil=lambda x,y:(y>222)&(y<330)
sumv=lambda x,y:(np.hypot(x,y-500)>26)&(y<540)
cone=lambda x,y:~((y>505)&(np.abs(x)<14))
P=scat(24000,lambda x,y:(df(x,y)>1.7)&(df(x,y)<62)&(sl(x,y)<1.5)&sumv(x,y)&cone(x,y),2.7,1); nc=0
for x,y in P:
    q=float(df(x,y)); u=rng.random(); far=q>19; dens=.62 if q<14 else .40
    g=float(fbm(x*.05,y*.05,21)); H_=float(ht(x,y))
    if vil(x,y):
        if H_<29.7: continue
        dens*=.75
    if y>478: dens*=.35
    if 60<y<215: dens*=.62
    _u,_v=(x-34)*.727+(y-74)*.686,(x-34)*.686-(y-74)*.727 # просвет к луне
    if _u>6 and abs(_v)<2.5+_u*.10: continue
    if u>dens: continue
    # не заслонять вершину вдоль просветов
    if not free(x,y,.9): continue
    if y<30 and abs(x)<16 and y>-14 and rng.random()<.35: continue
    if y>395: n='pine_l0' if far else 'pine_s%d'%rng.integers(2); s=rng.uniform(.8,1.3)
    elif y>335: n=('pine_l0' if far else ('pine_s%d'%rng.integers(2) if rng.random()<ss(335,380,y) else 'cedar_f%d'%rng.integers(2))); s=rng.uniform(.8,1.25)
    elif y<78 and g>.50 and not far: n='bamboo%d'%rng.integers(3); s=rng.uniform(.85,1.15)
    elif vil(x,y) and g>.56 and not far: n='bamboo%d'%rng.integers(3); s=rng.uniform(.8,1.1)
    elif far: n='cedar_l%d'%rng.integers(2); s=rng.uniform(.8,1.25)
    else: n='cedar_n%d'%rng.integers(3) if (78<=y<222 and rng.random()<.62 and q>1.9) else 'cedar_f%d'%rng.integers(2); s=rng.uniform(.8,1.2)
    if n.startswith('cedar_n') and q<2.6: continue
    tree(n,x,y,s); nc+=1
P=scat(16000,lambda x,y:(df(x,y)>.15)&(df(x,y)<13)&(ht(x,y)>29.2*((y>222)&(y<330))-50),1.25,2) # камни
for x,y in P:
    q=float(df(x,y)); 
    if rng.random()>(.30 if q<2.2 else .13) or not free(x,y,.5): continue
    big=rng.random()<.30; n='m:rock_moss_set_01_%d'%rng.integers(6) if big and q>1.1 else 'm:rock_moss_set_02_%d'%rng.integers(7); s=rng.uniform(.35,.8) if big else rng.uniform(.25,.75)
    put(n,x,y,rng.random()*TAU,s,dz=-.16*s-.05,tx=rng.normal()*.2,ty=rng.normal()*.2); SHADE.append((x,y,.9*s))
P=scat(90000,lambda x,y:(df(x,y)>-.9)&(df(x,y)<15)&(ht(x,y)>np.where(vil(x,y),29.62,-90)),.62,3) # травы и папоротники
for x,y in P:
    q=float(df(x,y)); g=float(fbm(x*.12,y*.12,31)); u=rng.random()
    if in_area(x,y,-1.5) and y>82: continue
    if q<-.2 and u>.22: continue
    if not free(x,y,.10) or steep(x,y)>.95: continue
    if y>385:
        if u<.10: put('grass3',x,y,rng.random()*6,rng.uniform(.8,1.3),col=False)
        continue
    if y<78:
        if g>.56 and u<.55: put('susuki',x,y,rng.random()*6,rng.uniform(.7,1.1),col=False) if q>.3 and rng.random()<.5 else put('grass2',x,y,rng.random()*6,rng.uniform(.8,1.2),col=False)
        elif g<.40 and u<.42 and q>-.3: put('higan%d'%rng.integers(2),x,y,rng.random()*6,rng.uniform(.75,1.15),col=False)
        elif u<.55: put('grass%d'%rng.integers(3),x,y,rng.random()*6,rng.uniform(.7,1.3),col=False)
        elif u<.62 and q>.5: put('m:fern_02_%d'%rng.integers(4),x,y,rng.random()*6,rng.uniform(.7,1.2),col=False)
    elif vil(x,y):
        if float(ht(x,y))<30.2 and u<.6: put('reed',x,y,rng.random()*6,rng.uniform(.7,1.1),col=False)
        elif u<.4: put('susuki' if g>.5 else 'grass%d'%rng.integers(3),x,y,rng.random()*6,rng.uniform(.7,1.2),col=False)
    else:
        if u<(.60 if q<6 and y<200 else .34) and q>.1: put('m:fern_02_%d'%rng.integers(4),x,y,rng.random()*6,rng.uniform(.75,1.5),col=False)
        elif u<.72: put('grass%d'%rng.integers(2),x,y,rng.random()*6,rng.uniform(.7,1.2),col=False)
        elif u<.77 and q>.3: put('m:weed_plant_02_%d'%rng.integers(4),x,y,rng.random()*6,rng.uniform(1.2,2.2),col=False)
P=scat(9000,lambda x,y:(df(x,y)<.6)&(ht(x,y)<29.35)&vil(x,y),1.5,4) # камыш в воде
for x,y in P:
    if (float(fbm(x*.13,y*.13,41))>.52 or df(x,y)>-1.2) and rng.random()<.5 and free(x,y,.5) and not(math.hypot(x,y-308.5)<14.3) and not(abs(x)<1.8 and y<250) and ht(x,y)>28.5: put('reed',x,y,rng.random()*6,rng.uniform(.7,1.15),z=29.35,col=False)
for q in((6,-6.2,1.1),(-9,60.5,.9),(30,68.5,1.),(-26,96,1.),(16,176.5,1.2),(-14,293,1.)): put('m:root_cluster_01_0' if 0 else 'm:tree_stump_01_0',q[0],q[1],rng.random()*6,q[2],dz=-.05); 
r_=np.random.default_rng(55); n=60000; X=np.concatenate([r_.uniform(-32,72,n),r_.uniform(-32,32,n)]); Y=np.concatenate([r_.uniform(70,196,n),r_.uniform(335,524,n)]); K=map_coordinates(RED,[(Y-Y0)/S,(X-X0)/S],order=1); D_=df(X,Y); m=(r_.random(2*n)<K*.85)&(D_<3.5) # отдельные листья клёна
for x,y in np.c_[X,Y][m]: put('leaf',x,y,r_.random()*TAU,r_.uniform(.8,1.45),dz=.05+(.03 if df(x,y)<0 else .02),tx=r_.normal()*.30,ty=r_.normal()*.30,col=False)
r8=np.random.default_rng(88) # трава и камешки на островках, чтобы не были голыми холмиками
for x,y in scat(60000,lambda x,y:(df(x,y)<-.7)&vil(x,y)&(ht(x,y)>29.72),.55,8):
    g=float(fbm(x*.31,y*.31,51)); u=r8.random()
    if not free(x,y,.35) or math.hypot(x-0,y-308.5)<14.5: continue
    if g>.50 and u<.75: put('grass%d'%r8.integers(3),x,y,r8.random()*6,r8.uniform(.55,1.05),col=False)
    elif g>.44 and u<.35: put('susuki',x,y,r8.random()*6,r8.uniform(.5,.8),col=False)
    elif u<.10: put('peb%d'%r8.integers(3),x,y,r8.random()*6,r8.uniform(.5,1.3),dz=-.01,col=False)
exec(open(T+'/things.py').read())
