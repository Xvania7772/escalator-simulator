class_name Foe extends Fighter
## Враг: замечает, подходит, кружит, бьёт по очереди с соседями. Боссы — в boss.gd.
var d:={}; var kind:=""; var id:=""; var home:=Vector3.ZERO; var hyaw:=0.0; var active:=false; var boss:=false; var backstab:=true; var cd:=1.0; var cur:={}; var part:=0; var path:PackedVector3Array; var path_t:=0.0; var side:=1.0; var side_t:=0.0; var rest:="stand"; var phase:=1; var ally_t:=-1.0; var bow:=false; var see_t:=0.0; var gone:=false; var behind:=false; var skip:=0; var hat:=0.0; var patrol:=[]; var pi_:=0; var pwait:=0.0; var used:={}; var lost_t:=0.0; var dorm:=false; var acc:=0.0; var peace:=false; var o_:={}
static var tokens:=0; static var lull:=0; static var lull_by:=0 # затишье: после чужой атаки остальные ждут, чтобы у героя было окно ответить
func setup(k:String,o:={})->Foe:
	o_=o; kind=k; d=Foes.D()[k]; id=o.get("id",""); rad=d.get("rad",.36); tall=d.get("tall",1.75); team=1; boss=d.get("boss",false); title=d.name; hpmax=d.hp*o.get("hpk",1.0); hp=hpmax; poisemax=d.poise; poise=poisemax; bow=o.get("bow",false); rest=o.get("rest","stand"); patrol=o.get("patrol",[])
	body(d.model,d.get("scale",1.0))
	if d.get("left",false): rig.attach(Cast.weapon(d.weapon),true); blades.clear()
	else: arm(d.weapon,d.get("weapon2",""))
	rig.two=d.get("two",false) and rest=="stand"; rig.grip_off=d.get("grip",-.20); rig.idle=d.rest; rig.idle_t=randf()*3; rig.walk_v=1.3; rig.run_v=4.0; rig.st_idle=.45; rig.idle_speed=randf_range(.85,1.1); side=1.0 if randf()<.5 else -1.0
	match rest:
		"sit": rig.idle="Sit_Floor_Idle"; rig.st_idle=0.0
		"lie": rig.idle="Skeletons_Inactive_Floor_Pose"; rig.st_idle=0.0; rig.ground=0.0
		"still": rig.idle="Skeleton_Inactive_Standing_Pose"
	return self
## Встать заново на своё место (отдых у жаровни, смерть героя)
func renew(stay_dead:=false)->void:
	finish(); rig.set_param("dissolve",0.0); rig.set_param("blood",0.0); rig.act={}; rig.stop_up(); rig.add={}; hp=hpmax; poise=poisemax; stop=0; inv=0; phase=1; used.clear(); active=false; see_t=0; ally_t=-1; path.clear(); evi=0; mv=Vector3.ZERO; push=Vector3.ZERO; vy=0; air_t=0; rest=o_.get("rest","stand"); rig.two=false; rig.idle={"sit":"Sit_Floor_Idle","lie":"Skeletons_Inactive_Floor_Pose","still":"Skeleton_Inactive_Standing_Pose"}.get(rest,d.rest); rig.st_idle=.45 if rest=="stand" else 0.0; rig.ground=0.0 if rest=="lie" else 1.0; rig.position=Vector3.ZERO
	if stay_dead: dead=true; gone=true; rig.visible=false; collision_layer=0; set_physics_process(false); return
	dead=false; gone=false; collision_layer=2; set_physics_process(true); rig.visible=true; global_position=home; yaw=hyaw; rig.rotation.y=yaw; fall_y=home.y; to("rest"); rig.start_fade(.01)
func place(p:Vector3,y:float)->void: position=p; home=p; yaw=y; hyaw=y; rig.rotation.y=y; to("rest"); fall_y=p.y
func hero()->Player: return Game.me.hero if Game.me else null
func tcol()->Color: return Color(.70,.62,.55)
func warn(_a:Dictionary)->void: var c:=Color(1,.18,.10) if atk.kind=="grab" else Color(1,.90,.75); Fx.glint(blade_tip(),c,1.0 if atk.kind!="grab" else 1.7,.35); Snd.at("grab_warn" if atk.kind=="grab" else "glint",global_position+Vector3.UP,-7)
func blade_tip()->Vector3: 
	if blades.is_empty(): return chest()
	var b:Dictionary=blades[0]; return b.n.global_transform*Vector3(0,b.b*.92,0)
func can_see(h:Player)->bool:
	var D:=flat(h.global_position); if D>d.sight*(1.35 if h.sprinting else 1.0): return false
	if D>4.5 and ang(h.global_position)>1.45: return false
	if absf(h.global_position.y-global_position.y)>5.0: return false
	return h.seen(self)
func alert(delay:=0.0,called:=false)->void:
	if active or dead or (Game.me and Game.me.boss and not boss): return # в бой с боссом никто не вмешивается
	if delay>0: ally_t=delay; return
	if not rig.stance.is_empty(): rig.stance={}; rig.start_fade(.3)
	active=true; lost_t=0.0; tgt=hero(); if rest in ["sit","lie","still"]: to("rise"); rig.st_idle=.45; rig.ground=1.0; var c:={"sit":"Sit_Floor_StandUp","lie":"Skeletons_Awaken_Floor","still":"Skeletons_Awaken_Standing"}[rest] as String; rig.play(c,PackedVector2Array(),.2); Snd.at("rise",global_position,-4)
	elif bow: to("bow"); 
	else: to("chase")
	rig.idle=d.idle; rig.two=d.get("two",false) and st!="rise"; cd=randf_range(.2,.8)
	if called: return # позванный дальше не зовёт, иначе встаёт вся деревня
	var L:=all.filter(func(f): return f is Foe and f!=self and not f.active and not f.dead and not f.boss and f.st=="rest" and f.global_position.distance_to(global_position)<7.5)
	L.sort_custom(func(a,b): return a.global_position.distance_squared_to(global_position)<b.global_position.distance_squared_to(global_position))
	for f in L.slice(0,2): f.alert(randf_range(.25,.9))
func _physics_process(d0:float)->void:
	if gone or rig==null: return
	var h:=hero(); if h==null: return
	if kind=="archer": rig.bow_w=move_toward(rig.bow_w,1.0 if st=="atk" and cur.get("n","")=="shot" else 0.0,d0*4.0)
	var D:=global_position.distance_to(h.global_position); dorm=D>58.0 and st=="rest"; rig.visible=D<(130.0 if boss else 75.0); rig.near_by(D); if dorm: return
	skip+=1; acc+=d0; if D>22 and st=="rest" and skip%(3 if D<40 else 8)!=0: return
	var dt:=base(acc if st=="rest" else d0); acc=0.0
	if ally_t>0: ally_t-=dt; if ally_t<=0: alert(0.0,true)
	cd-=dt; rig.lookw=move_toward(rig.lookw,.5 if active and st in ["chase","circle"] else 0.0,dt*3)
	var ph:=fmod(phase,9)
	if ph<0: return
	think(dt,h,D); gravity_move(dt); if not dead: footsteps(dt)
	late(dt)
	if fall_y-global_position.y>9 and not dead: hp=0; die()
func think(dt:float,h:Player,D:float)->void:
	match st:
		"rest": resting(dt,h,D)
		"bow": mv=Vector3.ZERO; face(h.global_position,4,dt); var k:=sin(clampf(t/1.9,0,1)*PI); rig.add={"spine":[Vector3.RIGHT,32*k],"chest":[Vector3.RIGHT,18*k],"head":[Vector3.RIGHT,14*k]}; if t>1.9: rig.add={}; to("chase")
		"rise": mv=Vector3.ZERO; if rig.playing()=="" and t>.3: rig.two=d.get("two",false); to("chase")
		"chase": chase(dt,h,D)
		"circle": circle(dt,h,D)
		"atk": striking(dt)
		"hit": mv=mv.move_toward(Vector3.ZERO,dt*16); if t>.55: to("chase"); cd=maxf(cd,randf_range(.1,.5))
		"parried": mv=mv.move_toward(Vector3.ZERO,dt*16); if t>(.95 if not boss else .8): to("chase"); cd=.3
		"broken": mv=mv.move_toward(Vector3.ZERO,dt*16); if t>(2.5 if not boss else 3.2): poise=poisemax; rig.stop(.3); to("chase"); cd=.4
		"gripped": mv=Vector3.ZERO; if t>2.0: to("chase")
		"downed": mv=mv.move_toward(Vector3.ZERO,dt*12); if t>1.7: poise=poisemax; rig.stop(.3); to("chase"); cd=.6
		"hop": mv=-fwd()*maxf(0,7.5*(1-t/.5)); if t>.55: to("chase"); cd=.25
		"back": going_home(dt,h,D)
		"dead": mv=mv.move_toward(Vector3.ZERO,dt*10); dying()
		_: mv=Vector3.ZERO
func resting(dt:float,h:Player,D:float)->void:
	mv=Vector3.ZERO
	if d.model=="foot" and rest=="stand" and rig.stance.is_empty(): Cast.relaxed(rig) # пока спокоен, руки опущены
	if patrol.size()>1 and rest=="stand":
		var p:Vector3=patrol[pi_]; pwait-=dt
		if flat(p)<.6: pi_=(pi_+1)%patrol.size(); pwait=randf_range(1.5,4.0)
		elif pwait<=0: walk_to(p,d.walk,dt)
	elif flat(home)<.5: yaw=rotate_toward(yaw,hyaw,dt*2)
	if h.dead or D>40: see_t=0; return
	if boss: return
	if peace and hp>=hpmax: 
		if bow and D<6 and st=="rest" and rig.idle!="Sit_Floor_Idle": var k:=clampf((6.0-D)/2.0,0,1); rig.add={"spine":[Vector3.RIGHT,30*k],"chest":[Vector3.RIGHT,16*k],"head":[Vector3.RIGHT,12*k]}; face(h.global_position,3,dt)
		return
	if can_see(h): see_t+=dt*(2.5 if D<6 else 1.0); 
	else: see_t=maxf(0,see_t-dt)
	if see_t>.35 or (rest!="stand" and D<(4.0 if rest!="sit" else 5.0) and h.seen(self)): alert()
func walk_to(p:Vector3,sp:float,dt:float,turn:=6.0)->void:
	path_t-=dt; var goal:=p
	if not Nav.line(global_position,p):
		if path_t<=0 or path.is_empty(): path_t=.6; path=Nav.path(global_position,p)
		while path.size()>1 and flat(path[0])<.55: path.remove_at(0)
		if path.size(): goal=path[0]
	var dv:=goal-global_position; dv.y=0; face(goal,turn,dt); mv=mv.move_toward(dv.normalized()*sp*clampf(cos(minf(1.57,ang(goal))),.25,1.0),dt*18)
func busy()->bool: return (Engine.get_physics_frames()<lull and lull_by!=get_instance_id()) or tokens>=(1 if G.s.lvl.hp+G.s.lvl.str<6 else 2)
func chase(dt:float,h:Player,D:float)->void:
	if h.dead: to("back"); return
	if D>28 or home.distance_to(global_position)>34:
		lost_t+=dt
		if lost_t>2.0 and not boss: to("back"); return
	else: lost_t=0
	if D<d.pref+1.2 and (D>d.get("keep",0.0) or ret_t>1.2): to("circle"); return
	if D<d.get("keep",0.0):
		ret_t+=dt; retreat(dt,h,D) # пятится недолго, иначе его не догнать
		if cd<=0: pick(h,D);
	else: walk_to(h.global_position,d.speed,dt,8.0); 
	if cd<=0 and D<9 and st=="chase": pick(h,D)
var ret_t:=0.0
func retreat(dt:float,h:Player,_D:float)->void:
	face(h.global_position,7,dt); var o:=(global_position-h.global_position); o.y=0; o=o.normalized(); if World.me.sdf(global_position.x+o.x,global_position.z+o.z)<.6: o=o.rotated(Vector3.UP,1.3*side)
	mv=mv.move_toward(o*d.walk*1.35,dt*12)
func circle(dt:float,h:Player,D:float)->void:
	if h.dead: to("back"); return
	ret_t=maxf(0,ret_t-dt*.45); face(h.global_position,6.5,dt); side_t-=dt; if side_t<=0: side_t=randf_range(1.0,2.6); side=-side if randf()<.6 else side
	var to_:=(h.global_position-global_position); to_.y=0; var f:=to_.normalized(); var r:=Vector3(-f.z,0,f.x)*side; var v=r*d.walk*.8; if D>d.pref+.4: v+=f*d.walk*1.2
	elif D<d.pref-.7 and ret_t<.6: v-=f*d.walk
	var q=global_position+v.normalized()*.9; if World.me.sdf(q.x,q.z)<.5: side=-side; v=f*.2
	mv=mv.move_toward(v,dt*9); if D>d.pref+2.4 or not Nav.line(global_position,h.global_position): to("chase"); return
	if cd<=0: pick(h,D)
func pick(h:Player,D:float)->void:
	if not boss and busy() and kind!="archer": cd=randf_range(.25,.7); return
	if ang(h.global_position)>1.1 and not boss: return
	if kind=="archer" and D>3 and not h.seen(self): cd=.3; walk_to(h.global_position,d.speed,.016); return
	var g:=D-h.rad-rad+.5; var L:=[]; var sum:=0.0
	for a in d.atks:
		if g<a.min or g>a.max or a.get("ph",1)>phase: continue
		var w:float=a.w*(.30 if used.get(a.n,0)>0 else 1.0); L.append([a,w]); sum+=w
	if L.is_empty(): return
	var r:=randf()*sum
	for q in L: r-=q[1]; if r<=0: go(q[0]); return
	go(L[-1][0])
func go(a:Dictionary)->void:
	for k in used: used[k]-=1
	used[a.n]=2; cur=a; part=0; tokens+=0 if boss else 1; hold=not boss; tgt=hero(); begin(tune(a.s[0])); Snd.at("grunt" if not boss else "growl",global_position+Vector3.UP,-9,scale_k)
var hold:=false
func tune(a:Dictionary)->Dictionary: return a
func striking(dt:float)->void:
	tick_atk(dt); if st!="atk": return
	if part+1<cur.s.size() and t>=atk.next+.10 and not hero().dead:
		if boss or flat(hero().global_position)<cur.max+1.5: part+=1; begin(tune(cur.s[part])); return
	if t>=atk.end:
		var then:String=atk.get("then",""); finish(); cd=randf_range(d.cd[0],d.cd[1]); rig.stop(.25); to(then if then!="" else "chase"); if then=="hop": rig.play("Dodge_Backward",PackedVector2Array([Vector2(0,.05),Vector2(.5,1)]),.08)
func finish()->void:
	if not hold: return
	hold=false; tokens=maxi(0,tokens-1); lull=Engine.get_physics_frames()+int((1.0 if G.s.lvl.hp+G.s.lvl.str<6 else .6)*Engine.physics_ticks_per_second); lull_by=get_instance_id()
func to(s:String)->void:
	if st=="atk" and s!="atk": finish()
	super(s); if s in ["chase","circle"]: rig.two=d.get("two",false)
func power()->float: return d.get("dk",1.0)+.10*G.s.get("ng",0)
func event(n:String)->void:
	match n:
		"slam": Snd.at("slam",blade_tip(),0,scale_k); var p:=blade_tip(); p.y=World.me.h(p.x,p.z)+.05; dust(p,1.3,9)
		"quake": quake(2.7)
		"draw": Snd.at("bow_draw",global_position,-3)
		"shoot": Snd.at("bow_shoot",global_position,0); Shot.arrow(self,hero())
func quake(r:float,fire:=false)->void:
	var p:=global_position+fwd()*1.4*scale_k; p.y=World.me.h(p.x,p.z)+.05; Snd.at("slam",p,3,scale_k); dust(p,1.8,14); Fx.ring(p,r*1.15,Color(1,.40,.10) if fire else Color(.6,.62,.7,1),.55); near_shake(p,.6)
	for f in foes(): if Vector2(f.global_position.x-p.x,f.global_position.z-p.z).length()<r and absf(f.global_position.y-p.y)<1.2 and not f in done: done.append(f); f.hurt({"from":self,"dmg":22.0 if not fire else 26.0,"poise":30.0,"pos":f.chest(),"dir":(f.global_position-p).normalized(),"kind":"light","push":4.0,"gb":0.0,"fire":fire})
func near_shake(p:Vector3,v:float)->void: var h:=hero(); if h and h.cam: h.cam.shake(v*clampf(1.4-h.global_position.distance_to(p)/14.0,0,1))
func going_home(dt:float,h:Player,D:float)->void:
	if flat(home)<.7: active=false; hp=hpmax if h.dead else hp; to("rest"); rig.idle=d.rest if rest!="sit" else "Sit_Floor_Idle"; rig.two=false; rest="stand" if rest!="sit" else rest; return
	walk_to(home,d.walk*1.3,dt); if not h.dead and D<9 and can_see(h): to("chase"); lost_t=0
func hurt(h:Dictionary)->String:
	if dead or st=="cut" or inv>0: return "inv"
	if h.from.team==team: return ""
	if not active: 
		h.dmg*=1.25; active=true; tgt=hero(); rig.idle=d.idle; rig.two=d.get("two",false); if rest!="stand": rest="stand"; rig.st_idle=.45; rig.ground=1.0
	hp-=h.dmg; if h.kind!="crit" and st!="broken": poise-=h.poise; poise_t=3.0
	var ink:=kind in ["hollow","archer"]; Snd.at("armor" if kind in ["hollow","guard"] else "wood" if kind=="archer" else "flesh",h.pos,0,scale_k); push=h.dir*h.push*(.35 if boss else .55 if d.get("hyper",false) else 1.0)
	if ink: Fx.sparks(h.pos,h.dir,12); Fx.puff(h.pos,Color(.10,.09,.10),.5,5)
	else: Fx.blood(h.pos,h.dir,20,Color(.05,.07,.08) if kind=="bride" else Color(.20,.008,.006))
	rig.set_param("flash",Color(1,.92,.8,.28)); get_tree().create_timer(.07).timeout.connect(rig.set_param.bind("flash",Color(0,0,0,0))); rig.hit(h.dir,.55 if boss else 1.0); rig.set_param("blood",clampf((1.0-hp/hpmax)*.9,0,.7)); Game.ev("foe_hit",{"f":self,"d":h.dmg})
	if hp<=0: hp=0; die(); return "hit"
	if h.kind=="crit": to("downed"); rig.play("Hit_B",PackedVector2Array([Vector2(0,.15),Vector2(.35,.45),Vector2(1.1,.6),Vector2(1.7,1)]),.05); return "hit"
	if poise<=0 and st!="broken": crumble(); return "hit"
	if st=="broken": return "hit"
	if not d.get("hyper",false) and (st!="atk" or t<atk.wind*.75 or h.poise>30): to("hit"); rig.play("Hit_A" if randf()<.6 else "Hit_B",PackedVector2Array([Vector2(0,.05),Vector2(.14,.35),Vector2(.55,1)]),.04)
	return "hit"
func crumble()->void:
	to("broken"); rig.two=false; Snd.at("break",global_position+Vector3.UP,2); Fx.ring(chest(),1.1*scale_k,Color(1,.75,.4),.35,false); rig.play("Hit_B",PackedVector2Array([Vector2(0,0),Vector2(.28,.38),Vector2(2.2 if not boss else 2.9,.52),Vector2(2.5 if not boss else 3.2,1)]),.06)
func parried(_by:Player)->void:
	poise-=d.get("parry",999.0); poise_t=4.0; stop=.10; push=-fwd()*2.4; dust(global_position,.6,5)
	if poise<=0: crumble()
	else: to("parried"); rig.play("Hit_A",PackedVector2Array([Vector2(0,.0),Vector2(.16,.40),Vector2(.8,1)]),.04)
func gripped(by:Player,back:bool)->void: behind=back; to("gripped"); rig.two=false; if not back: yaw=atan2(by.global_position.x-global_position.x,by.global_position.z-global_position.z); rig.play("Hit_B",PackedVector2Array([Vector2(0,.38),Vector2(.4,.45),Vector2(2.0,.6)]),.12)
func die()->void:
	if dead: return
	dead=true; finish(); to("dead"); rig.two=false; Snd.at("foe_death",global_position,0,scale_k); rig.play("Death_A" if randf()<.5 or boss else "Death_B",PackedVector2Array(),.12,{"hold":true}); collision_layer=0; if Game.me: Game.me.on_kill(self)
func dying()->void:
	var T:=1.5 if not boss else 3.2; if t>T: rig.set_param("dissolve",clampf((t-T)/1.7,.001,1)); if evi==0: evi=1; Fx.embers(global_position+Vector3.UP*.4,50 if not boss else 160,.7*scale_k)
	if t>T+1.8: gone=true; rig.visible=false; set_physics_process(false); for q in trail: q.visible=false
func dust(p:Vector3,k:float,n:int)->void: ## на воде брызги, на снегу снег, на земле пыль
	match surface():
		"water": p.y=World.me.water+.03; Fx.splash(p,k*1.5); World.me.ripple(p,k)
		"snow": Fx.puff(p,Color(.85,.9,1),k,n)
		_: Fx.puff(p,Color(.5,.45,.4),k,n)
