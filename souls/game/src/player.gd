class_name Player extends Fighter
## Безымянный под управлением игрока.
var stam:=100.0; var stam_t:=0.0; var cam:Cam; var lock:Fighter; var buf:=""; var buf_t:=0.0; var combo:=0; var combo_t:=0.0; var charge:=0.0; var charging:=false; var parry_t:=-1.0; var sprinting:=false; var dodge_dir:=Vector3.ZERO; var dodge_step:=false; var blocking:=false; var move_in:=Vector2.ZERO; var heal_done:=false; var crit_t:Fighter; var safe:=Vector3.ZERO; var hold_dodge:=0.0; var ctl:=true; var combat_t:=0.0; var last_hit:=""; var regen_k:=1.0; var flask_node:Node3D; var stat:={"dmg":0.0,"hits":0,"parry":0,"by":{},"took":0.0,"tookn":0}
const IFRAME:=[.05,.35]; const DODGE:=.60; const PARRY:=.18; const BUF:=.20
func _init()->void: super(); tall=1.72; rad=.34; team=0; bound=false
func setup()->Player:
	body("hero"); rig.st_idle=.35; equip(G.s.weapon); refresh(true); return self
func refresh(full:=false)->void:
	var h:=G.hpmax(); if full: hp=h; stam=G.stmax(); 
	hp=minf(hp,h); hpmax=h; poisemax=52; poise=poisemax; crack()
func revive(p:Vector3,y:float)->void:
	global_position=p; yaw=y; rig.rotation.y=y; dead=false; vy=0; mv=Vector3.ZERO; push=Vector3.ZERO; air_t=0; fall_y=p.y; lock=null; stop=0; inv=0; combat_t=0; combo=0; combo_t=0; buf=""; charge=0; charging=false; unroll(); rig.act={}; rig.stop_up(); rig.add={}; to("move"); hp=hpmax; stam=G.stmax(); rig.set_param("blood",0.0); rig.set_param("dissolve",0.0); velocity=Vector3.ZERO; safe=p; rig.start_fade(.01); rig.reset_springs()
func crack()->void: rig.set_param("age",clampf(.18+.055*G.s.deaths,.18,1.0))
func equip(w:String)->void:
	G.s.weapon=w
	match w:
		"katana": arm("katana")
		"naginata": arm("naginata")
		"twin": arm("twin_r","twin_l")
	var m:Dictionary=Moves.hero()[w]; rig.idle=m.idle; rig.two=m.two; rig.grip_off=-.20 if w=="katana" else -.52; rig.stance={}; stance()
func stance()->void:
	var rel=lock==null and combat_t<=0 and G.s.weapon!="naginata"
	if rel and rig.stance.is_empty(): Cast.relaxed(rig); rig.start_fade(.35); rig.idle="Idle"
	elif not rel and not rig.stance.is_empty(): var m:Dictionary=Moves.hero()[G.s.weapon]; rig.start_fade(.18); rig.stance={}; rig.two=m.two; rig.idle=m.idle
func tcol()->Color: return Color(.80,.86,.95)
func power()->float: return G.dmgk()*(1.0+charge*.75)*(1.35 if atk.kind=="crit" and false else 1.0)
func power_p()->float: return 1.0+charge*.6
func can_ctl()->bool: return ctl and not dead and not G.frozen
# ---------- ввод
func _unhandled_input(e:InputEvent)->void:
	if not can_ctl(): return
	if e.is_action_pressed("light"): put("light")
	elif e.is_action_pressed("heavy"): put("heavy")
	elif e.is_action_pressed("dodge"): put("dodge")
	elif e.is_action_pressed("block"): put("parry")
	elif e.is_action_pressed("heal"): put("heal")
	elif e.is_action_pressed("weapon"): put("weapon")
	elif e.is_action_pressed("lock"): toggle_lock()
func put(a:String)->void: buf=a; buf_t=BUF
func take(a:String)->bool:
	if buf==a and buf_t>0: buf=""; return true
	return false
func wish()->Vector3:
	if not can_ctl(): return Vector3.ZERO
	move_in=Input.get_vector("left","right","fwd","back"); var b:=Basis(Vector3.UP,cam.yaw if cam else 0.0); return b*Vector3(move_in.x,0,move_in.y)
func spend(v:float)->bool:
	if stam<=0: Snd.ui("no_stam",-8); return false
	stam-=v; stam_t=.7; return true
# ---------- цель
func targets()->Array: return all.filter(func(f): return f.team!=0 and not f.dead and f is Foe and f.active and f.global_position.distance_to(global_position)<(26.0 if f.boss else 17.0) and seen(f))
func seen(f:Fighter)->bool: var q:=PhysicsRayQueryParameters3D.create(global_position+Vector3.UP*1.5,f.global_position+Vector3.UP*f.tall*.8,4); return get_world_3d().direct_space_state.intersect_ray(q).is_empty()
func toggle_lock()->void:
	if lock: lock=null; return
	var best:=1e9; var f0:=cam.aim() if cam else fwd()
	for f in targets(): var d:Vector3=f.chest()-(cam.global_position if cam else chest()); var a:=f0.angle_to(d.normalized()); var s:=a*9.0+d.length()*.35; if a<1.25 and s<best: best=s; lock=f
	if lock: Snd.ui("lock",-14)
	elif cam: cam.yaw=yaw+PI
var flick:=0.0
func switch_lock(dt:float)->void:
	flick=maxf(0,flick-dt); if lock==null or cam==null: return
	if not is_instance_valid(lock) or lock.dead or lock.global_position.distance_to(global_position)>(34.0 if lock.boss else 22.0): 
		lock=null; var L:=targets(); L.sort_custom(func(a,b): return flat(a.global_position)<flat(b.global_position)); if L.size() and flat(L[0].global_position)<9: lock=L[0]
		return
	var x:=Input.get_action_strength("lright")-Input.get_action_strength("lleft")+clampf(cam.mouse.x/90.0,-1,1); if absf(x)<.7 or flick>0: return
	flick=.35; var r:=cam.global_basis.x; var base_:=(lock.global_position-global_position).normalized(); var best:=9.0; var pickd:Fighter
	for f in targets(): if f!=lock: var d:Vector3=(f.global_position-global_position).normalized(); var s:=r.dot(d-base_)*signf(x); if s>.05 and s<best: best=s; pickd=f
	if pickd: lock=pickd; Snd.ui("lock",-16)
# ---------- кадр
func _physics_process(d0:float)->void:
	if rig==null: return
	var dt:=base(d0); buf_t-=d0; combo_t-=dt; combat_t-=dt; stam_t-=dt; if stam_t<=0 and not charging: stam=minf(G.stmax(),stam+40.0*dt*(.45 if blocking else 1.0)*regen_k)
	switch_lock(d0); tgt=lock if lock or st!="atk" or not is_instance_valid(tgt) else tgt; if Game.me and Game.me.in_fight: combat_t=2.5
	var w:=wish(); var run:=false; blocking=false
	match st:
		"move": run=true; ground(dt,w)
		"atk": attack(dt,w)
		"dodge": dodging(dt,w)
		"hit": mv=mv.move_toward(Vector3.ZERO,dt*18); if t>.42 or (t>.26 and take("dodge") and start_dodge(w)): if st=="hit": to("move")
		"guardbreak": mv=mv.move_toward(Vector3.ZERO,dt*18); if t>1.05: to("move"); poise=poisemax
		"down": mv=mv.move_toward(Vector3.ZERO,dt*9); if t>1.25: to("move")
		"heal": healing(dt,w)
		"crit": critting(dt)
		"parried": mv=mv.move_toward(Vector3.ZERO,dt*20); if t>.30: to("move")
		"fall": mv=mv.move_toward(w*3.0,dt*4)
		_: mv=mv.move_toward(Vector3.ZERO,dt*20)
	if st!="atk": charge=0.0; charging=false
	gravity_move(dt)
	if is_on_floor() and st=="fall": to("move")
	if not dead: falling()
	if run or st in ["heal","cut","talk"]: footsteps(dt)
	stance(); rig.look=Vector2(clampf(angle_difference(yaw,atan2((lock.global_position-global_position).x,(lock.global_position-global_position).z)),-1,1) if lock and is_instance_valid(lock) else 0.0,0); rig.lookw=move_toward(rig.lookw,.6 if lock and st=="move" else 0.0,dt*4); late(dt)
	if cam: cam.tick(d0)
	RenderingServer.global_shader_parameter_set("hero_pos",global_position); RenderingServer.global_shader_parameter_set("see",Vector4(global_position.x,global_position.y+1.15,global_position.z,0.0 if Game.me==null or Game.me.mode!="play" or Game.me.cam.cine else 1.0))
func falling()->void:
	if air_t>.25 and st in ["move","dodge"] and vy<-5: to("fall"); rig.play("Jump_Idle",PackedVector2Array(),.2,{"loop":true})
	if air_t>.7 and fall_y-global_position.y>7.0: die("fall"); return
	if is_on_floor() and st=="move" and World.me and World.me.sdf(global_position.x,global_position.z)>1.0: safe=global_position
	if World.me and World.me.in_water(global_position) and global_position.y<World.me.water-1.35: die("water")
func landed()->void:
	var h:=fall_y-global_position.y; Snd.at("land",global_position,-4); if cam: cam.shake(.2)
	if h>4.0: harm((h-4.0)*22.0); if hp<=0: die("fall")
	if rig.playing()=="Jump_Idle": rig.stop(.2)
func ground(dt:float,w:Vector3)->void:
	var m:=minf(1.0,w.length()); var want_sprint:=Input.is_action_pressed("sprint") and can_ctl(); if G.pad and Input.is_action_pressed("dodge") and can_ctl(): hold_dodge+=dt; want_sprint=want_sprint or hold_dodge>.25
	else: hold_dodge=0.0
	var bl:=Input.is_action_pressed("block") and can_ctl(); sprinting=want_sprint and m>.5 and stam>0 and not bl
	if take("parry"): parry_t=PARRY; combat_t=4.0; rig.play_up("Block",PackedVector2Array([Vector2(0,0),Vector2(.07,.45),Vector2(.3,.55)]),{"hold":true,"fin":.05}); Snd.at("cloth",global_position,-10)
	parry_t-=dt; blocking=bl and parry_t<PARRY-.05
	if bl:
		combat_t=3.0
		if rig.up.is_empty(): rig.play_up("Blocking",PackedVector2Array(),{"hold":true,"fin":.08})
	elif parry_t<=0 and not rig.up.is_empty(): rig.stop_up()
	var sp:=lerpf(1.7,4.4,smoothstep(.35,.95,m)) if m>.1 else 0.0
	if bl: sp=minf(sp,2.0)
	if sprinting: sp=6.5; stam-=11.0*dt; stam_t=.35
	mv=mv.move_toward(w.normalized()*sp if m>.1 else Vector3.ZERO,dt*(30.0 if m>.1 else 24.0))
	if lock and not sprinting: face(lock.global_position,11.0,dt)
	elif m>.1: yaw=rotate_toward(yaw,atan2(w.x,w.z),dt*(11.0 if not sprinting else 7.0))
	rig.lean=rig.lean.lerp(Vector2(0,5.0 if sprinting else 0.0),dt*6)
	act(w)
func act(w:Vector3)->bool:
	if take("dodge"): return start_dodge(w)
	if take("light"): return start_light(w)
	if take("heavy"): return start_heavy(w)
	if take("heal"): start_heal(); return true
	if take("weapon"): next_weapon(); return true
	return false
func aim_at(w:Vector3)->void:
	if lock: yaw=rotate_toward(yaw,atan2((lock.global_position-global_position).x,(lock.global_position-global_position).z),1.2); return
	if w.length()>.2: yaw=atan2(w.x,w.z)
	var best:=2.9; var f0:Fighter # мягкое доведение на ближнего врага спереди
	for f in foes(): var d:=flat(f.global_position); if d<best and ang(f.global_position)<.85: best=d; f0=f
	tgt=f0; if f0: yaw=atan2((f0.global_position-global_position).x,(f0.global_position-global_position).z)
func start_light(w:Vector3)->bool:
	aim_at(w); if try_crit(): return true
	var M:Dictionary=Moves.hero()[G.s.weapon]; var dash:=sprinting and mv.length()>5.0; var a:Dictionary=M.dash if dash else M.light[combo%3 if combo_t>0 else 0]
	if combo_t<=0: combo=0
	if not spend(a.stam): return false
	rig.stop_up(); combat_t=5.0; begin(a); if not dash: combo+=1
	combo_t=a.end+.35; return true
func start_heavy(w:Vector3)->bool:
	var a:Dictionary=Moves.hero()[G.s.weapon].heavy; aim_at(w); if not spend(a.stam): return false
	rig.stop_up(); combat_t=5.0; begin(a); combo=0; charging=true; charge=0.0; return true
func attack(dt:float,w:Vector3)->void:
	if charging: # заряд: поза замаха держится, пока держат кнопку
		var hold:float=atk.wind*.58
		if t>=hold:
			if Input.is_action_pressed("heavy") and can_ctl() and charge<1.0:
				charge=minf(1.0,charge+dt/.95); t=hold; rig.at=hold; rig.kick.x=charge*-3.0+sin(Time.get_ticks_msec()*.05)*charge*.5
				if lock: face(lock.global_position,6,dt)
			else: 
				charging=false; if charge>=1.0: Fx.glint(tip(),Color(1,.8,.5),1.1); Snd.at("charge",global_position,-6)
	tick_atk(dt); if st!="atk": return
	if charging: mv=Vector3.ZERO # на заряде стоим, рывок — после
	if w.length()>.3 and t<atk.wind*.5 and not lock: yaw=rotate_toward(yaw,atan2(w.x,w.z),dt*5)
	if t>=atk.next and buf_t>0 and (buf=="light" or buf=="heavy"): if act(w): return
	if t>=atk.cancel and act(w): return
	if t>=atk.cancel and buf=="parry" and buf_t>0: rig.stop(.12); to("move"); return
	if t>=atk.cancel+.08 and w.length()>.4 or t>=atk.end-.03: rig.stop(.22); to("move")
func tip()->Vector3: var b:Dictionary=blades[0]; return b.n.global_transform*Vector3(0,b.b*.9,0)
func start_dodge(w:Vector3)->bool:
	if not spend(22.0): return false
	rig.stop_up(); var none:=w.length()<.2; dodge_step=lock!=null or none; dodge_dir=-fwd() if none else w.normalized(); to("dodge"); done.clear(); combo_t=0
	if dodge_step:
		var l:=Vector2(-Basis(Vector3.UP,yaw).x.dot(dodge_dir),fwd().dot(dodge_dir)); var c:="Dodge_Forward" if l.y>.7 else "Dodge_Backward" if l.y<-.7 else ("Dodge_Right" if l.x>0 else "Dodge_Left"); rig.play(c,PackedVector2Array([Vector2(0,.08),Vector2(.34,.72),Vector2(DODGE,1.0)]),.05)
	else: yaw=atan2(dodge_dir.x,dodge_dir.z); rig.play("Dodge_Forward",PackedVector2Array([Vector2(0,.1),Vector2(DODGE,1.0)]),.06)
	Snd.at("dodge",global_position,-5); var s:=surface(); if s=="leaf": Fx.leaves(global_position,12)
	elif s=="water": Fx.splash(global_position,1.0)
	elif s=="snow": Fx.puff(global_position,Color(.9,.93,1),.8)
	else: Fx.puff(global_position,Color(.4,.37,.34),.5,4)
	return true
func dodging(dt:float,w:Vector3)->void:
	var u:=t/DODGE; var sp:=9.4*pow(1-clampf(u,0,1),1.35)*(.86 if dodge_step else 1.0); mv=dodge_dir*maxf(sp,1.2 if u<.8 else .3); if lock and dodge_step: face(lock.global_position,8,dt)
	if not dodge_step: var k:=smoothstep(.04,.80,u); rig.spin(TAU*k,Vector3.RIGHT); rig.tuck=sin(clampf(u/.86,0,1)*PI); rig.ground=0.0
	if t>=.42 and buf_t>0 and act(w): unroll(); return
	if t>=DODGE: unroll(); to("move")
func unroll()->void: rig.spin(0,Vector3.RIGHT); rig.tuck=0; rig.ground=1.0; rig.start_fade(.10)
func to(s:String)->void:
	if st=="dodge" and s!="dodge": unroll()
	if s!="move" and st!=s: rig.stop_up(); parry_t=-1
	super(s)
func rolling()->bool: return st=="dodge" and t>=IFRAME[0] and t<=IFRAME[1]
# ---------- лечение и оружие
func start_heal()->void:
	if G.s.gourds<=0: Snd.ui("no_stam",-6); return
	to("heal"); heal_done=false; rig.play_up("Use_Item",PackedVector2Array([Vector2(0,.0),Vector2(.40,.35),Vector2(.95,.62),Vector2(1.30,1.0)])); rig.weapon_r.visible=true
	if flask_node==null: flask_node=World.piece("gourd"); var b:=BoneAttachment3D.new(); b.bone_name="grip.l"; rig.sk.add_child(b); b.add_child(flask_node)
	flask_node.visible=true; Snd.at("cloth",global_position,-6)
func healing(dt:float,w:Vector3)->void:
	mv=mv.move_toward(w*1.3,dt*14); if w.length()>.2 and not lock: yaw=rotate_toward(yaw,atan2(w.x,w.z),dt*5)
	elif lock: face(lock.global_position,8,dt)
	if t>.62 and not heal_done: heal_done=true; G.s.gourds-=1; hp=minf(hpmax,hp+hpmax*.46+18); Snd.at("drink",global_position); Fx.embers(chest(),26,.4,Color(1,.65,.25)); Fx.flash(chest(),Color(1,.6,.25),1.6,.6)
	if t>1.0 and take("dodge") and start_dodge(w): flask_node.visible=false; return
	if t>1.28: flask_node.visible=false; to("move")
func next_weapon()->void:
	var L:Array=G.s.weapons; if L.size()<2: return
	equip(L[(L.find(G.s.weapon)+1)%L.size()]); combat_t=2.0; rig.play_up("Interact",PackedVector2Array([Vector2(0,.2),Vector2(.35,.75)])); Snd.at("draw",global_position,-4); combo_t=0; G.changed.emit()
# ---------- добивание
func try_crit()->bool:
	for f in foes():
		if not f is Foe or absf(f.global_position.y-global_position.y)>1.2: continue
		var d:=flat(f.global_position); var open:bool=f.st=="broken" and d<2.3+f.rad and ang(f.global_position)<1.0; var behind:bool=not f.boss and f.st!="broken" and f.backstab and d<1.35+f.rad and ang(f.global_position)<.7 and f.fwd().dot((global_position-f.global_position).normalized())<-.55 and not f.st in ["atk","rise"]
		if open or behind:
			crit_t=f; f.gripped(self,behind); var dir=(f.global_position-global_position); dir.y=0; dir=dir.normalized(); yaw=atan2(dir.x,dir.z); var a:Dictionary=Moves.hero()[G.s.weapon].crit; begin(a,.08); atk=a; st="crit"; inv=2.0; done.clear(); combat_t=4; Snd.at("crit_in",global_position,-4); return true
	return false
func critting(dt:float)->void:
	mv=Vector3.ZERO; if not is_instance_valid(crit_t): to("move"); return
	var a:Dictionary=Moves.hero()[G.s.weapon].crit; var d:=crit_t.global_position-global_position; d.y=0; var w:=.80+crit_t.rad; if t<a.wind: mv=d.normalized()*clampf((d.length()-w)*9.0,-3,8)
	if t>=a.wind and done.is_empty():
		done.append(crit_t); stop=.12; crit_t.stop=.12; var dmg:float=a.dmg*G.dmgk(); crit_t.hurt({"from":self,"dmg":dmg,"poise":0.0,"pos":crit_t.chest(),"dir":fwd(),"kind":"crit","push":0.0}); Snd.at("crit",global_position,2); Fx.blood(crit_t.chest()+fwd()*.3,fwd(),46); if cam: cam.shake(.55)
	if t>=a.end: inv=.25; rig.stop(.2); crit_t=null; to("move")
# ---------- получить удар
func struck(f:Fighter,r:String,h:Dictionary)->void:
	super(f,r,h); if r=="hit": stat.dmg+=h.dmg; stat.hits+=1; if cam: cam.shake(.16 if h.kind=="light" else .34)
	elif r=="deflect": stop=.09; if cam: cam.shake(.35)
func harm(d:float)->void: stat.took+=d; stat.tookn+=1; hp=maxf(0,hp-d); Game.ev("harm",{"d":d})
func hurt(h:Dictionary)->String:
	if dead or inv>0 or st=="crit" or not ctl and st!="talk": last_hit="inv"; return "inv"
	if rolling() and h.kind!="grab": last_hit="dodge"; if Game.me: Game.ev("dodged",{}); return "dodge"
	var front:=ang(h.pos if h.kind=="arrow" else h.from.global_position)<1.35
	if parry_t>0 and st=="move" and front and h.kind!="grab": # отражение
		last_hit="parry"; stat.parry+=1; parry_t=-1; stam=minf(G.stmax(),stam+18); stam_t=0; Snd.at("parry",global_position+Vector3.UP,2); Fx.sparks(h.pos,-h.dir,44,Color(1,.78,.40)); Fx.glint(h.pos,Color(1,.9,.7),1.5,.22); stop=.09; if cam: cam.shake(.35)
		rig.play_up("Block_Attack",PackedVector2Array([Vector2(0,.2),Vector2(.10,.42),Vector2(.42,.8)]),{"fin":.03}); if h.from is Foe and h.kind!="arrow": h.from.parried(self)
		return "parry"
	if blocking and front and h.kind!="grab":
		var c:float=(h.dmg*.85+h.poise*.35)*(2.4 if h.gb>0 else 1.0); stam-=c; stam_t=.9; push=h.dir*h.push*1.6; Snd.at("block",global_position+Vector3.UP,0); Fx.sparks(h.pos,-h.dir,16); if cam: cam.shake(.22)
		if stam<=0: 
			stam=0; last_hit="guard"; harm(h.dmg*.5); if hp<=0: die("hit"); return "hit"
			to("guardbreak"); rig.play("Hit_B",PackedVector2Array([Vector2(0,0),Vector2(.25,.35),Vector2(.8,.6),Vector2(1.05,1)]),.05); Snd.at("guardbreak",global_position,2); return "hit"
		rig.play_up("Block_Hit",PackedVector2Array([Vector2(0,.1),Vector2(.30,.7)]),{"fin":.03}); harm(h.dmg*(.30 if h.gb>0 else .08)); if hp<=0: die("hit")
		last_hit="block"; return "block"
	last_hit="hit"; if h.from is Foe: var bn:String=h.from.cur.get("n","?")+str(h.from.part); stat.by[bn]=stat.by.get(bn,0)+1
	harm(h.dmg); poise-=h.poise; poise_t=2.5; push=h.dir*h.push; Fx.blood(h.pos,h.dir,18); Snd.at("hurt",global_position,1); Snd.at("flesh",global_position,-2); if cam: cam.shake(.4)
	rig.set_param("blood",clampf(1.0-hp/hpmax,0,.8)); combat_t=5.0
	if hp<=0: die("hit"); return "hit"
	if h.kind in ["heavy","grab"] or poise<=0 and h.poise>35: to("down"); poise=poisemax; inv=1.0; rig.play("Hit_B",PackedVector2Array([Vector2(0,0),Vector2(.30,.35),Vector2(.9,.7),Vector2(1.25,1)]),.05); push=h.dir*h.push*2.2
	elif st!="atk" or poise<=0 or not atk.get("hyper",false): 
		if poise<=0: poise=poisemax
		if st=="heal" and flask_node: flask_node.visible=false
		to("hit"); rig.play("Hit_A",PackedVector2Array([Vector2(0,.05),Vector2(.12,.35),Vector2(.42,1)]),.04)
	rig.hit(h.dir,1.0); return "hit"
func die(why:String)->void:
	if dead: return
	dead=true; hp=0; lock=null; to("dead"); mv=Vector3.ZERO; rig.play("Death_A" if why!="water" else "Death_B",PackedVector2Array(),.1,{"hold":true}); Snd.at("death",global_position,2); if Game.me: Game.me.on_death(why)
func rustle()->void: Snd.at("cloth",global_position,-12)
