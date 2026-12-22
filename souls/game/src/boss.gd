class_name Boss extends Foe
## Боссы: выход, вторая фаза, особые приёмы.
var guarding:=false; var healed:=false; var hid:=false; var strikes:=0; var fire:=false; var arena:=Vector3.ZERO; var arena_r:=14.0; var started:=false; var dodge_cd:=0.0; var mark:=Vector3.ZERO; var spin_a:=0.0; var flameL:OmniLight3D; var fmesh:GPUParticles3D
var dying_stop:=false; var press:=0.0
signal phase2
func setup(k:String,o:={})->Foe:
	super(k,o); backstab=false; arena=o.get("arena",Vector3.ZERO); arena_r=o.get("r",14.0); rig.two=false
	if k!="bride": rig.st_idle=0.0; rig.idle="Sit_Floor_Idle"; rest="sit"
	return self
func renew(stay_dead:=false)->void:
	super(stay_dead); started=false; guarding=false; healed=false; strikes=0; fire=false; dying_stop=false; rig.st_act=.22; if flameL: flameL.queue_free(); flameL=null; fmesh.queue_free(); fmesh=null
	rig.set_param("blaze",0.0); if kind=="bride" and not stay_dead: hid=true; rig.set_param("dissolve",1.0); collision_layer=0
	else: hid=false
	if kind=="last" and stay_dead: gone=true; dead=true; rig.visible=true; dying_stop=true; rig.idle="Sit_Floor_Idle"; rig.st_idle=0.0; for i in 3: rig.tick(.05)
func start()->void: # сразу в бой (после выхода)
	started=true; active=true; tgt=hero(); rig.idle=d.idle; rig.st_idle=.40; rig.ground=1.0; rig.two=d.get("two",false); rest="stand"; cd=.9; to("chase"); if G.args.get("ph","")=="2": hp=hpmax*.5; phase_up()
func think(dt:float,h:Player,D:float)->void:
	dodge_cd-=dt; press=maxf(0,press-dt*.55); if h.st=="heal" and st in ["chase","circle"] and cd>.15: cd=.15
	if hid and st=="dark": dark(dt,h); return
	if st=="sidestep": mv=mv.move_toward(Vector3.ZERO,dt*13); face(h.global_position,8,dt); if t>.55: to("chase"); cd=minf(cd,.15)
	elif st=="heal": mv=Vector3.ZERO; if t>1.05 and not healed: healed=true; hp=minf(hpmax,hp+hpmax*.16); Snd.at("drink",global_position); Fx.embers(chest(),30)
	if st=="heal" and t>1.4: to("chase"); cd=.3
	if st=="turn2": mv=Vector3.ZERO; inv=.3; turning(dt,h); return
	if st in ["sidestep","heal"]: return
	if kind=="last" and st in ["chase","circle"] and dodge_cd<=0 and h.st=="atk" and D<3.4 and h.t<h.atk.wind and randf()<(.045 if phase==1 else .07): sidestep(h); return
	if kind=="last" and phase==1 and not healed and hp<hpmax*.62 and st=="circle" and D>3.0: to("heal"); rig.two=false; rig.play_up("Use_Item",PackedVector2Array([Vector2(0,0),Vector2(.5,.35),Vector2(1.05,.62),Vector2(1.4,1)])); return
	super(dt,h,D)
	if st=="atk" and atk.has("spin"): spin_a=TAU*atk.spin*smoothstep(atk.wind,atk.wind+1.15,t); rig.rotation.y=yaw+spin_a
	if st=="atk" and atk.has("hop"): rig.position.y=atk.hop*sin(clampf((t-.4)/(atk.wind-.36),0,1)*PI)
	else: rig.position.y=move_toward(rig.position.y,(.10+.05*sin(t*2.0)) if d.get("float",false) and not dead and active else 0.0,dt*3.0)
	arena_hold()
func arena_hold()->void:
	if arena==Vector3.ZERO: return
	var o:=global_position-arena; o.y=0; if o.length()>arena_r-1.0: push+=-o.normalized()*(o.length()-arena_r+1.0)*2.0
func busy()->bool: return false
func sidestep(h:Player)->void:
	dodge_cd=randf_range(2.2,4.5); to("sidestep"); var b:=(global_position-h.global_position); b.y=0; b=b.normalized(); var s:=b.rotated(Vector3.UP,PI*.5*side); var v:=(b*.7+s).normalized(); mv=v*9.0; rig.play("Dodge_Left" if side>0 else "Dodge_Right",PackedVector2Array([Vector2(0,.05),Vector2(.5,1)]),.06); Snd.at("dodge",global_position,-3); Fx.puff(global_position,Color(.9,.93,1),.7)
func tune(a:Dictionary)->Dictionary:
	if fire and not a.get("fire",false): a=a.duplicate(true); a.fire=true; a.dmg*=1.10; a.tc=Color(1.6,.55,.12)
	return a
func tcol()->Color: return Color(1.6,.55,.12) if fire else Color(.62,.80,.90) if kind=="bride" else Color(.75,.80,.95)
func pick(h:Player,D:float)->void:
	if kind=="bride" and phase==2 and strikes<=0 and randf()<.34: vanish(); return
	super(h,D)
func hurt(h:Dictionary)->String:
	if hid or st=="turn2": return "inv"
	if guarding and h.from is Player and ang(h.from.global_position)<1.3 and h.kind!="crit": # зеркальное отражение
		guarding=false; Snd.at("parry",h.pos,2); Fx.sparks(h.pos,-h.dir,40); h.from.stop=.08; h.from.stam=maxf(0,h.from.stam-20); h.from.push=h.dir*-3.5; h.from.to("hit"); h.from.rig.play("Hit_A",PackedVector2Array([Vector2(0,.05),Vector2(.12,.35),Vector2(.42,1)]),.04); rig.stop_up(); cur={"n":"answer","min":0,"max":4,"s":[Foes.A("2H_Melee_Attack_Slice",.50,.12,.95,27,{"lunge":[.32,.6,6.0]})]}; part=0; begin(tune(cur.s[0])); return "deflect"
	var r:=super(h); if r=="hit" and h.kind!="crit": press+=1.0
	if press>=2.6 and not dead and (st in ["chase","circle"] or st=="atk" and t>atk.end-atk.wind*0.0-.75 and t>atk.on[-1][1] if atk.has("on") and atk.on.size() else st in ["chase","circle"]): press=0.0; answer()
	if not dead and phase==1 and hp<=hpmax*.52 and kind!="guard" and not st in ["gripped","downed"]: phase_up()
	return r
## Ответ на натиск: короткий широкий удар или отскок с выпадом
func answer()->void:
	var n:Array={"guard":["shove","sweep","spin"],"bride":["cross","whirl"],"last":["triple","stab"]}[kind]; var w:String=n[randi()%n.size()]; if kind=="last" and randf()<.5: sidestep(hero()); cd=.05; return
	for a in d.atks: if a.n==w: finish(); go(a); return
func _physics_process(d0:float)->void:
	super(d0); if not dead and active and phase==1 and hp<=hpmax*.52 and kind!="guard" and st in ["chase","circle"]: phase_up()
	if flameL: flameL.global_position=blade_tip().lerp(global_position+Vector3.UP*1.2,.35); fmesh.global_transform=blades[0].n.global_transform*Transform3D(Basis(),Vector3(0,.5,0))
func phase_up()->void:
	phase=2; to("turn2"); evi=0; rig.two=false; poise=poisemax; guarding=false; rig.stop_up()
	if kind=="bride": rig.play("Spellcast_Summon",PackedVector2Array([Vector2(0,0),Vector2(1.4,.45),Vector2(3.0,.9)]),.25)
	else: rig.play("Taunt_Longer",PackedVector2Array([Vector2(0,0),Vector2(1.2,.35),Vector2(3.0,.9)]),.25)
	phase2.emit()
func turning(_dt:float,h:Player)->void:
	face(h.global_position,3,_dt)
	if kind=="bride":
		if t>1.25 and evi==0: evi=1; Snd.ui("bride_scream",-2); Game.me.douse(true); near_shake(global_position,.6); for i in 6: World.me.ripple(global_position,2.0)
		if t>2.6: vanish()
	else:
		if t>1.1 and evi==0: evi=1; ignite(); near_shake(global_position,.7); quake(3.4,true)
		if t>2.8: rig.stop(.3); to("chase"); cd=.2
func ignite()->void:
	fire=true; Snd.at("ignite",global_position,4); Game.me.storm(true); flameL=OmniLight3D.new(); flameL.light_color=Color(1,.42,.10); flameL.light_energy=4.0; flameL.omni_range=9; flameL.shadow_enabled=G.cfg.gfx>0; add_child(flameL)
	fmesh=GPUParticles3D.new(); fmesh.amount=70; fmesh.lifetime=.55; fmesh.top_level=true; fmesh.local_coords=false; var m:=ParticleProcessMaterial.new(); m.emission_shape=ParticleProcessMaterial.EMISSION_SHAPE_BOX; m.emission_box_extents=Vector3(.01,.40,.01); m.gravity=Vector3(0,2.6,0); m.initial_velocity_max=.4; m.scale_min=.6; m.scale_max=1.4; m.color=Color(1,.45,.12)*2.6; fmesh.process_material=m; fmesh.draw_pass_1=Fx.q("flame",Vector2(.16,.26)); add_child(fmesh); rig.set_param("blaze",1.0)
func event(n:String)->void:
	match n:
		"gather": Snd.at("water_gather",global_position,0); for i in 3: World.me.ripple(global_position+Vector3(randf()-.5,0,randf()-.5)*3,1.8)
		"wave": 
			Snd.at("wave",global_position,3); for a in [-.42,0.0,.42] if phase==2 else [0.0]: Shot.mk(self,"wave",global_position+fwd()*1.4,fwd().rotated(Vector3.UP,a)*10.5,24.0,{"w":1.5,"life":1.9})
		"sink": hid=true; Snd.at("sink",global_position,2); Fx.splash(global_position,3.0); World.me.ripple(global_position,3.0); fade(true)
		"mark": var h:=hero(); mark=h.global_position+h.mv*.35; mark=keep(mark); global_position=Vector3(mark.x,World.me.h(mark.x,mark.z)+.02,mark.z); Snd.at("bell_low",mark,0); for i in 4: get_tree().create_timer(i*.17).timeout.connect(func(): if is_instance_valid(self): World.me.ripple(mark,2.6); Fx.ring(Vector3(mark.x,World.me.water,mark.z),2.5,Color(.5,.75,.85),.5))
		"emerge":
			hid=false; fade(false); Snd.at("emerge",global_position,4); Fx.splash(global_position,4.0); Fx.ring(Vector3(global_position.x,World.me.water,global_position.z),3.0,Color(.7,.9,1),.5); near_shake(global_position,.7); done.clear(); face(hero().global_position,99,1)
			for f in foes(): if flat(f.global_position)<2.5: f.hurt({"from":self,"dmg":32.0,"poise":60.0,"pos":f.chest(),"dir":(f.global_position-global_position).normalized(),"kind":"heavy","push":5.0,"gb":0.0})
		"guard_on": guarding=true; Fx.glint(blade_tip(),Color(.7,.85,1),.9); Snd.at("draw",global_position,-4)
		"guard_off": guarding=false
		"arc": Snd.at("fire_arc",global_position,3); Shot.mk(self,"arc",global_position+fwd()*1.2+Vector3.UP*.9,fwd()*13.0,24.0,{"w":1.35,"life":1.5,"roll":.35 if randf()<.5 else -.35})
		"fire": quake(3.1,true)
		_: super(n)
func to(s:String)->void:
	if s!="atk": guarding=false
	if hid and s in ["chase","circle","broken","hit","parried"]: hid=false; fade(false)
	super(s)
func keep(p:Vector3)->Vector3:
	if arena==Vector3.ZERO: return p
	var o:=p-arena; o.y=0; return arena+o.limit_length(arena_r-2.0)
func fade(v:bool)->void: 
	var tw:=create_tween(); tw.tween_method(func(x): rig.set_param("dissolve",x),0.0 if v else 1.0,1.0 if v else 0.0,.35); collision_layer=0 if v else 2
# невеста во тьме: исчезает, слышен бубенец и виден отблеск клинков, потом рывок оттуда
func vanish()->void: rig.stop(.2); to("dark"); hid=true; fade(true); strikes=3 if hp<hpmax*.3 else 2; Snd.at("sink",global_position,0); Fx.puff(global_position+Vector3.UP,Color(.25,.32,.34),2.4,16); mv=Vector3.ZERO; evi=0; cd=.7
func dark(dt:float,h:Player)->void:
	mv=Vector3.ZERO; cd-=dt
	if evi==0 and cd<=0: # место удара
		if strikes<=0: strikes=0; evi=9; hid=false; fade(false); global_position=keep(h.global_position+h.fwd()*-4.0) if Nav.g==null else keep(Nav.pos(Nav.near(Nav.cell(h.global_position-h.fwd()*5.0)))); face(h.global_position,99,1); to("chase"); cd=1.3; return
		evi=1; strikes-=1; var a:=randf()*TAU; var p:=keep(h.global_position+Vector3(sin(a),0,cos(a))*7.5); global_position=Vector3(p.x,World.me.h(p.x,p.z)+.05,p.z); face(h.global_position,99,1); t=0; Snd.at("bride_bell",global_position+Vector3.UP,5); 
	elif evi==1:
		face(h.global_position,6,dt); if t>.28 and t-dt<=.28: Fx.glint(chest()+fwd()*.6,Color(.65,.9,1),2.0,.5); Snd.at("glint",global_position,2)
		if t>.62: hid=false; fade(false); hid=false; cur={"n":"dash","min":0,"max":99,"s":[Foes.A("Dualwield_Melee_Attack_Stab",.42,.20,.55,27,{"w":"both","lunge":[.30,.62,19.0],"push":4.2,"turn":.30})]}; part=0; tgt=null; begin(tune(cur.s[0])); evi=0; atk["then"]="dark" if strikes>0 else "chase"
func striking(dt:float)->void:
	super(dt); if st=="dark": hid=true; fade(true); evi=0; cd=.45
func dying()->void: if not dying_stop: super()
func die()->void:
	if dead: return
	super(); if kind=="bride": Game.me.douse(false)
	if flameL: var tw:=create_tween(); tw.tween_property(flameL,"light_energy",0.0,1.5); fmesh.emitting=false
