class_name Game extends Node3D
## Ход игры: загрузка, жаровни, предметы, бой с боссами, смерть, сюжет, концовки.
static var me:Game
var w:World; var air:Air; var hero:Player; var cam:Cam; var ui:UI; var foes:={}; var bosses:={}; var mode:="load"; var in_fight:=false; var hot:=false; var boss:Boss; var acts:=[]; var near_:Dictionary={}; var skip:=false; var braz:={}; var zone:=-1; var lost_n:Node3D; var wall:MeshInstance3D; var wallm:ShaderMaterial; var arena:=Vector3.ZERO; var arena_r:=0.0; var hints:=[]; var suzus:=[]; var secrets:=[]; var ghost:Rig; var bell_t:=3.0; var orins:={}; var gendzo:Rig; var gates:={}; var bell:Node3D; var bell_a:=0.0; var bell_v:=0.0; var t:=0.0; var ended:=false; var steps_n:=[]; var last_rig:Boss; var beam:Node3D; var calm:=0.0; var menu_cam:=0; var sitter:Rig; signal said(n:String); signal ready_
static func ev(n:String,o:Dictionary)->void: if me: me.on_ev(n,o)
func _ready()->void:
	me=self; Fighter.all.clear(); Foe.tokens=0; Foe.lull=0; ui=UI.new(); add_child(ui); Snd.setup(self); Fx.root=self; ui.loading(true); await frames(3); build(); await frames(2)
func frames(n:int)->void: for i in n: await get_tree().process_frame
func build()->void:
	var t0:=Time.get_ticks_msec(); w=World.new(); add_child(w); w.build(DisplayServer.get_name()!="headless"); await frames(1); ui.loadp(.45)
	air=Air.new(); add_child(air)
	air.setup(w); air.bright=G.cfg.bright; print("  мир ",Time.get_ticks_msec()-t0); Nav.build(w); print("  тропы ",Time.get_ticks_msec()-t0); await frames(1); ui.loadp(.6)
	cam=Cam.new(); add_child(cam); hero=Player.new(); hero.cam=cam; add_child(hero); hero.setup(); cam.who=hero; var i:=0
	for o in w.j.obj: thing(o); i+=1; if i%12==0: await frames(1); ui.loadp(.6+.35*i/w.j.obj.size())
	print("  жители ",Time.get_ticks_msec()-t0); mist_wall(); gfx(); print("загрузка ",Time.get_ticks_msec()-t0," мс"); ui.loadp(1.0); hero.position=Vector3(0,.1,0); hero.ctl=false; hero.set_physics_process(false); air.apply(0,Vector3.ZERO,true); await frames(2); ui.loading(false); ready_.emit()
	if G.args.has("start"): var a:Array=G.args.start.split(","); G.reset(); begin_at(Vector3(float(a[0]),0,-float(a[1])),deg_to_rad(float(a[2])) if a.size()>2 else PI)
	elif G.args.has("play"): new_game(G.args.play=="fast")
	elif not G.args.has("nomenu"): menu()
func gfx()->void:
	var q:int=G.cfg.gfx; air.quality(q); air.bright=G.cfg.bright; air.cur.h=0; w.shadow_n=[1,2,2][q]; w.range_k([.6,.85,1.0][q]); var vp:=get_viewport(); vp.msaa_3d=[Viewport.MSAA_DISABLED,Viewport.MSAA_2X,Viewport.MSAA_4X][q]; vp.scaling_3d_scale=[.77,1.0,1.0][q]; vp.scaling_3d_mode=Viewport.SCALING_3D_MODE_FSR if q==0 else Viewport.SCALING_3D_MODE_BILINEAR
	if q==0: vp.screen_space_aa=Viewport.SCREEN_SPACE_AA_FXAA
	else: vp.screen_space_aa=Viewport.SCREEN_SPACE_AA_DISABLED
# ---------- расстановка
func P(o:Dictionary)->Vector3: return Vector3(o.x,o.z,-o.y)
func thing(o:Dictionary)->void:
	var p:=P(o); var vis:=DisplayServer.get_name()!="headless"
	match String(o.t):
		"foe":
			if G.args.has("nofoes"): return
			var f:=Foe.new(); add_child(f); var pt:=[]; for q in o.get("patrol",[]): pt.append(Vector3(q[0],w.h(q[0],-q[1]),-q[1]))
			f.setup(o.k,{"id":o.id,"bow":o.get("bow",false),"rest":o.rest,"patrol":pt}); f.peace=o.get("peace",false); f.place(p+Vector3.UP*.05,o.yaw); foes[o.id]=f
		"boss":
			var b:=Boss.new(); add_child(b); var by:=Vector3(0 if o.k!="guard" else 8,0,-o.by); by.y=w.h(by.x,by.z)+.05; b.setup(o.k,{"id":o.id,"arena":Vector3(o.ax,o.z,-o.ay),"r":o.r}); b.place(by,0.0); b.set_meta("o",o); bosses[o.id]=b; b.phase2.connect(func(): boss_phase(b))
			if o.k=="bride": b.fade(true); b.hid=true
			if o.k=="last": last_rig=b
		"brazier":
			braz[o.id]={"o":o,"p":p}; var l:Array=w.lamps.filter(func(q): return q.c=="brazier" and q.n.position.distance_to(p)<3.0); if l.size(): braz[o.id].lamp=l[0]; l[0].on=0.0
			acts.append({"t":"brazier","p":p,"r":2.1,"id":o.id})
		"item": 
			var n:=Node3D.new(); add_child(n); n.position=p+Vector3.UP*.12; if vis: n.add_child(prop(o.item)); wisp(n)
			acts.append({"t":"item","p":p,"r":2.0,"id":o.id,"item":o.item,"n":o.get("n",1),"node":n}); if o.item in ["naginata","twin","seed","doll","ribbon","sandal","hammer"]: secrets.append(acts[-1])
		"note": 
			var n:=Node3D.new(); add_child(n); n.position=p; if vis and not o.note in ["grave","torii","names","snow"]: n.add_child(World.piece("scroll"))
			acts.append({"t":"note","p":p,"r":1.8,"id":o.id,"note":o.note,"node":n,"need":o.get("need","")})
		"hint": hints.append({"k":o.k,"p":p,"r":o.r})
		"suzu": suzus.append({"i":int(o.i),"p":p,"r":o.r})
		"orin": orins["b%d"%int(o.b)]={"p":p,"yaw":o.yaw}; acts.append({"t":"orin","p":p,"r":1.9,"id":"b%d"%int(o.b)})
		"gendzo": gendzo=npc("gendzo",p,o.yaw,"Sit_Chair_Idle" if false else "Interact"); acts.append({"t":"gendzo","p":p,"r":2.2})
		"door2","sgate","bridge": gate(o,p)
		"winch": acts.append({"t":"open","p":p,"r":1.8,"id":"gateB","lab":"Опустить мост"})
		"bell": bell=Node3D.new(); add_child(bell); bell.position=p; bell_model()
var actors:=[] # кто играет в сцене концовки
func npc(m:String,p:Vector3,y:float,clip:String)->Rig:
	var r:=Rig.new(); add_child(r); r.setup(m); r.position=p; r.rotation.y=y; r.idle=clip; r.st_idle=.3; r.visibility(60.0)
	if m=="suzu": Cast.relaxed(r)
	return r
func prop(i:String)->Node3D:
	var n:=Node3D.new(); var m:MeshInstance3D
	match i:
		"naginata","katana": var q:=Cast.weapon(i); q.rotation=Vector3(0,.4,PI/2-.1); n.add_child(q); return n
		"twin": for k in 2: var q:=Cast.weapon(["twin_r","twin_l"][k]); q.rotation=Vector3(0,.5+k*.5,PI/2-.05); n.add_child(q)
		"doll": m=World.piece("doll")
		"rope": m=World.piece("cutrope")
		"hammer": var q:=Cast.weapon("hammer"); q.rotation=Vector3(0,.4,PI/2-.1); n.add_child(q)
		"seed": m=World.piece("gourd"); m.scale=Vector3.ONE*.7
		"ribbon": m=World.piece("cloth_red")
		_: m=World.piece("bundle")
	if m: n.add_child(m)
	return n
func wisp(n:Node3D)->void: # тихий огонёк над находкой
	if DisplayServer.get_name()=="headless": return
	var g:=GPUParticles3D.new(); g.amount=14; g.lifetime=2.2; g.preprocess=2; var m:=ParticleProcessMaterial.new(); m.emission_shape=ParticleProcessMaterial.EMISSION_SHAPE_SPHERE; m.emission_sphere_radius=.16; m.gravity=Vector3(0,.18,0); m.initial_velocity_max=.12; m.scale_min=.5; m.scale_max=1.2; m.color=Color(.75,.88,1.0)*2.4; g.process_material=m; g.draw_pass_1=Fx.q("dot",Vector2(.03,.03)); g.position.y=.15; g.visibility_range_end=30; n.add_child(g)
	var l:=OmniLight3D.new(); l.light_color=Color(.6,.78,1); l.light_energy=.5; l.omni_range=1.8; l.position.y=.4; l.distance_fade_enabled=true; l.distance_fade_begin=22; l.distance_fade_length=6; n.add_child(l)
func gate(o:Dictionary,p:Vector3)->void:
	var n:=Node3D.new(); add_child(n); n.position=p; n.rotation.y=o.yaw; var g:={"n":n,"o":o,"open":false,"col":null,"t":o.t}; gates[o.id]=g; var sb:=StaticBody3D.new(); sb.collision_layer=5; sb.collision_mask=0; add_child(sb); g.col=sb; sb.position=p; sb.rotation.y=o.yaw; var cs:=CollisionShape3D.new(); var b:=BoxShape3D.new(); cs.shape=b; sb.add_child(cs)
	if o.t=="door2":
		g.a=World.piece("gate_dl"); g.b=World.piece("gate_dr"); var ab:AABB=g.a.mesh.get_aabb(); var hw:=absf(ab.position.x) if absf(ab.position.x)>ab.end.x else ab.end.x; g.a.position=Vector3(-hw if ab.end.x>.3 else hw,0,0) if false else Vector3.ZERO; n.add_child(g.a); n.add_child(g.b); b.size=Vector3(5.0,4,.4); cs.position.y=2; acts.append({"t":"open","p":p+Vector3(0,0,1.0),"r":2.4,"id":o.id,"lab":"Открыть ворота","need":"guard"})
	elif o.t=="sgate": 
		n.add_child(World.piece("sgate")); g.a=World.piece("sgate_d"); n.add_child(g.a); b.size=Vector3(3.4,3,.35); cs.position.y=1.5; acts.append({"t":"open","p":p+Vector3(sin(o.yaw),0,cos(o.yaw))*-1.1,"r":1.7,"id":o.id,"lab":"Снять засов","inside":true}); acts.append({"t":"locked","p":p+Vector3(sin(o.yaw),0,cos(o.yaw))*1.1,"r":1.4,"id":o.id})
	else: g.a=World.piece("drawbridge"); n.add_child(g.a); g.a.rotation.x=-1.25; b.size=Vector3(2.6,2.4,.3); cs.position=Vector3(0,1.2,.1); g.deck=true
func set_gate(id:String,open:bool,anim:=false)->void:
	if not gates.has(id): return
	var g:Dictionary=gates[id]; g.open=open; var o:Dictionary=g.o; var pp:=P(o)
	if g.t=="bridge":
		if g.col: g.col.get_child(0).disabled=open
		if not g.has("dk"): var sb:=StaticBody3D.new(); sb.collision_layer=5; add_child(sb); var cs:=CollisionShape3D.new(); var b:=BoxShape3D.new(); b.size=Vector3(2.2,.24,12.4); cs.shape=b; sb.add_child(cs); sb.position=pp+Vector3(0,-.10,6.0); g.dk=sb
		g.dk.get_child(0).disabled=not open; for k in 14: var q:=pp+Vector3(0,0,k); Nav.solid(q,.5,not open)
	else: g.col.get_child(0).disabled=open; for k in range(-2,3): Nav.solid(pp+Vector3(cos(o.yaw),0,-sin(o.yaw))*k*.8,.5,not open)
	var goal:=1.0 if open else 0.0
	if anim: var tw:=create_tween().set_trans(Tween.TRANS_SINE); tw.tween_method(func(v): gate_pose(g,v),1.0-goal,goal,2.4)
	else: gate_pose(g,goal)
func gate_pose(g:Dictionary,v:float)->void:
	match String(g.t):
		"door2": g.a.rotation.y=1.75*v; g.b.rotation.y=-1.75*v
		"sgate": g.a.rotation.y=1.7*v
		"bridge": g.a.rotation.x=lerpf(-1.25,0.0,v)
func bell_model()->void:
	if DisplayServer.get_name()=="headless": return
	var m:=World.piece("bell"); m.scale=Vector3.ONE*2.0; bell.add_child(m); bell.position.y+=0
func mist_wall()->void:
	wall=MeshInstance3D.new(); var c:=CylinderMesh.new(); c.top_radius=1; c.bottom_radius=1; c.height=1; c.cap_top=false; c.cap_bottom=false; c.radial_segments=64; c.rings=1; wall.mesh=c; wallm=Mats.sm("wall",{"a":0.0}); wall.material_override=wallm; wall.visible=false; wall.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(wall)
func set_wall(on:bool)->void:
	if on: wall.visible=true; wall.position=arena+Vector3.UP*2.2; wall.scale=Vector3(arena_r+.6,5.4,arena_r+.6)
	create_tween().tween_method(func(v): wallm.set_shader_parameter("a",v); if v<=.0 and not on: wall.visible=false,0.0 if on else 1.0,1.0 if on else 0.0,1.4)
# ---------- начало
func menu()->void:
	mode="menu"; hero.visible=false; hero.set_physics_process(false); cam.cine=true; Input.mouse_mode=Input.MOUSE_MODE_VISIBLE; Snd.music("menu"); menu_view(); ui.main_menu()
func menu_view()->void: var c:=Vector3(33.1,0,-72.6); c.y=w.h(c.x,c.z)+1.5; cam.global_transform=Transform3D(Basis(),c).looking_at(Vector3(37.2,w.h(35,-78)+2.6,-81.5),Vector3.UP); cam.c.fov=54; hero.global_position=c
func new_game(fast:=false)->void:
	G.reset(); G.save(); setup_state(); hero.refresh(true); place_hero(Vector3(0,0,2.4),PI); G.s.at="start"
	if not fast: await intro()
	play()
func begin_at(p:Vector3,y:float)->void: setup_state(); hero.refresh(true); place_hero(p,y); play()
func continue_game()->void:
	if not G.load_save(): new_game(); return
	setup_state(); hero.equip(G.s.weapon); hero.refresh(true); respawn_place(); play()
func setup_state()->void:
	ended=false; in_fight=false; boss=null; w.bride_on=1.0; storm(false,true); set_wall(false)
	for a in acts: if a.has("node"): a.node.visible=not a.id in G.s.taken and (a.get("need","")=="" or G.flag(a.need))
	for id in gates: set_gate(id,G.flag(id))
	for id in braz: light(id,id in G.s.lit)
	for id in bosses: bosses[id].renew(G.flag("dead_"+id))
	for id in foes: foes[id].renew()
	place_lost(); smith_state(); hero.equip(G.s.weapon); bell.visible=true; acts=acts.filter(func(a): return not a.t in ["bell","sit"])
	if G.flag("dead_last"): choice_acts(bosses.last.home); if sitter==null: sitter=npc("last",bosses.last.home,0.0,"Sit_Floor_Idle"); sitter.st_idle=0.0; sitter.tick(.1)
func place_hero(p:Vector3,y:float)->void: p.y=w.h(p.x,p.z)+.08; hero.revive(p,y); cam.yaw=y+PI; cam.pitch=-.10; cam.snap()
func respawn_place()->void:
	if braz.has(G.s.at): var o:Dictionary=braz[G.s.at].o; var p:=Vector3(o.sx,0,-o.sy); place_hero(p,atan2(o.x-o.sx,-(o.y-o.sy)))
	else: place_hero(Vector3(0,0,2.4),PI)
func play()->void:
	mode="play"; hero.visible=true; hero.rig.visible=true; hero.set_physics_process(true); hero.ctl=true; G.frozen=false; cam.cine=false; cam.c.transform=Transform3D(); cam.snap(); ui.hud(true); zone=-1; air.apply(-hero.global_position.z,hero.global_position,true)
	if DisplayServer.get_name()!="headless": Input.mouse_mode=Input.MOUSE_MODE_CAPTURED
	Snd.cur="-"; ui.fade(0.0,1.2)
# ---------- кадр
func _physics_process(dt:float)->void:
	if hero==null or air==null: return
	if mode=="play": tick(dt)
	if bell: bell_v+=(-bell_a*5.0-bell_v*.25)*dt; bell_a+=bell_v*dt; bell.rotation.x=bell_a*.16
	for id in orins: if orins[id].has("rig"): var R:Rig=orins[id].rig; var D:=R.global_position.distance_to(hero.global_position); R.near_by(D); if D<50: R.tick(dt)
	if gendzo: gendzo.near_by(gendzo.global_position.distance_to(hero.global_position))
	if gendzo and gendzo.visible and gendzo.position.distance_to(hero.global_position)<50: gendzo.tick(dt)
	if ghost: ghost.tick(dt)
	for r in actors: if is_instance_valid(r): r.tick(dt)
func _process(dt:float)->void:
	if air==null or hero==null: return
	t+=dt; var c:=get_viewport().get_camera_3d(); var p:=c.global_position if c and (cam.cine or mode!="play") else hero.global_position; air.apply(-p.z,p)
	var y:=-p.z; var z2:=smoothstep(200.0,225.0,y); Snd.ambient({"night":clampf(1.0-smoothstep(196,218,y),0,1)*.8,"rain":z2*(1-smoothstep(328,345,y)),"wind":.25+.75*smoothstep(330,400,y),"water":z2*(1-smoothstep(322,334,y))*.5,"fire":clampf(1.0-_brd(p)/9.0,0,1)})
func _brd(p:Vector3)->float:
	var d:=99.0
	for id in braz: if id in G.s.lit: d=minf(d,p.distance_to(braz[id].p))
	return d
func tick(dt:float)->void:
	G.s.time+=dt; var p:=hero.global_position; var y:=-p.z; in_fight=boss!=null; hot=in_fight; for id in foes: var f:Foe=foes[id]; if f.active and not f.dead and f.st!="back": var D:=f.global_position.distance_to(p); if D<24: in_fight=true; if D<11: hot=true
	calm=0.0 if in_fight else calm+dt; zones(y); near_act(); steps(dt,p)
	if arena_r>0 and boss: var o:=p-arena; o.y=0; if o.length()>arena_r-hero.rad: hero.push+=-o.normalized()*(o.length()-arena_r+hero.rad)*8.0
	for id in bosses:
		var b:Boss=bosses[id]; var o:Dictionary=b.get_meta("o")
		if boss==null and not b.dead and not b.gone and not hero.dead and y>o.line and y<o.ay+o.r and absf(p.x-o.ax)<o.r+3: boss_begin(b)
	if Input.is_action_just_pressed("use") and hero.can_ctl() and hero.st=="move" and not near_.is_empty(): use(near_)
	elif Input.is_action_just_pressed("bag") and hero.can_ctl(): ui.bag()
	if Input.is_action_just_pressed("pause") and not ui.busy(): ui.pause()
func zones(y:float)->void:
	var k:=0
	for i in Lore.ZONE.size(): if y>=Lore.ZONE[i][0]: k=i
	if k!=zone:
		var first:=zone==-1; zone=k; var key:="z%d"%k; if Lore.ZONE[k][1]!="" and (not G.flag(key) or not first): ui.zone(Lore.ZONE[k][1],Lore.ZONE[k][2]); G.setf(key)
	if boss==null and not ended: Snd.music("choice" if G.flag("dead_last") and k==4 else "z%d"%(k+1),4.0,-9.0)
func steps(dt:float,p:Vector3)->void: # подсказки, Судзу, бубенец
	for h in hints: if G.cfg.hints and not G.flag("h_"+h.k) and h.p.distance_to(p)<h.r: G.setf("h_"+h.k); ui.hint(h.k)
	for s in suzus:
		if G.flag("suzu%d"%s.i): continue
		var d:float=s.p.distance_to(p)
		if d<17 and ghost==null and not in_fight: ghost=npc("suzu",s.p,atan2(p.x-s.p.x,p.z-s.p.z),"Idle"); ghost.set_param("ghost",1.0); ghost.set_meta("i",s.i); Snd.at("bubenec",s.p,-2)
		if d<s.r and ghost and ghost.get_meta("i")==s.i: G.setf("suzu%d"%s.i); suzu_say(s.i)
		elif d>24 and ghost and ghost.get_meta("i")==s.i: ghost.queue_free(); ghost=null
	bell_t-=dt
	if bell_t<=0:
		bell_t=1.2; var b:=99.0; var q:Dictionary
		for a in secrets: if not a.id in G.s.taken: var d:float=a.p.distance_to(p); if d<b: b=d; q=a
		if b<13 and not in_fight: Snd.at("bubenec",q.p+Vector3.UP*.5,lerpf(1,-9,b/13.0)); bell_t=lerpf(1.6,5.5,b/13.0)
func suzu_say(i:int)->void:
	ui.sub("Судзу",Lore.SUZU[i],4.2); Snd.ui("suzu_%d"%i,0); var g:=ghost; g.play("Cheer" if i in [1,6] else "Interact",PackedVector2Array(),.2); await wait(2.6)
	if is_instance_valid(g): g.create_tween().tween_method(func(v): g.set_param("dissolve",v),0.0,1.0,1.4); await wait(1.5); if is_instance_valid(g): g.queue_free()
	if ghost==g: ghost=null
func near_act()->void:
	near_={}; if hero.dead or not hero.ctl or in_fight and boss: ui.prompt(""); return
	var p:=hero.global_position; var best:=9.0
	for a in acts:
		var d:Vector3=a.p-p; if absf(d.y)>2.2: continue
		var L:=Vector2(d.x,d.z).length(); if L>a.r or L>best or not usable(a): continue
		best=L; near_=a
	if lost_n and lost_n.global_position.distance_to(p)<2.0: near_={"t":"lost"}
	ui.prompt("" if near_.is_empty() else label(near_))
func usable(a:Dictionary)->bool:
	match String(a.t):
		"item","note": return not a.id in G.s.taken and a.node.visible
		"orin": return a.id in G.s.lit and not hot
		"brazier": return not hot
		"open": return not gates[a.id].open and (a.get("need","")=="" or G.flag("dead_"+a.need))
		"locked": return not gates[a.id].open
		"gendzo": return gendzo.visible and not hot
		"end": return ended==false
	return true
func label(a:Dictionary)->String:
	match String(a.t):
		"brazier": return "Сесть у огня" if a.id in G.s.lit else "Разжечь жаровню"
		"item": return "Подобрать"
		"note": return {"grave":"Осмотреть могилу","torii":"Осмотреть зарубки","snow":"Осмотреть следы","names":"Прочесть имена"}.get(a.note,"Прочесть")
		"orin": return "Говорить с О-Рин"
		"gendzo": return "Говорить с Гэндзо"
		"locked": return "Осмотреть ворота"
		"lost": return "Вернуть отголоски"
	return a.get("lab","")
# ---------- действия
func use(a:Dictionary)->void:
	match String(a.t):
		"lost": G.s.echo+=int(G.s.lost.n); G.s.lost=null; Snd.ui("echo_back",0); Fx.embers(lost_n.global_position+Vector3.UP*.6,60,.5,Color(.5,.75,1)); place_lost(); ui.toast("Отголоски вернулись к тебе"); G.save()
		"item": hero.rig.play("PickUp",PackedVector2Array([Vector2(0,.1),Vector2(.8,.9)]),.12); take(a)
		"note":
			Snd.ui("paper",-4); if not a.note in G.s.notes: G.s.notes.append(a.note)
			ui.read(Lore.NOTE[a.note][0],Lore.NOTE[a.note][1])
		"brazier":
			if not a.id in G.s.lit: ignite(a.id)
			else: rest(a.id)
		"orin": talk_orin(a.id)
		"gendzo": talk_gendzo()
		"locked": ui.toast("Заперто с той стороны"); Snd.at("locked",hero.global_position,-2)
		"open": open(a)
		"bell": finish("bell")
		"sit": finish("sit")
func take(a:Dictionary)->void:
	G.s.taken.append(a.id); a.node.visible=false; give(a.item,a.n); G.save()
func give(i:String,n:=1)->void:
	Snd.ui("pickup",-3); G.s.items[i]=G.s.items.get(i,0)+n
	if i in ["naginata","twin"]: G.s.weapons.append(i)
	if i=="ore": G.s.ore+=n
	ui.found(i)
func open(a:Dictionary)->void:
	hero.ctl=false; hero.mv=Vector3.ZERO; hero.to("cut"); hero.rig.play("Interact",PackedVector2Array(),.15); await wait(.6); Snd.at("gate" if a.id!="gateB" else "bridge",a.p,2); G.setf(a.id); set_gate(a.id,true,true); await wait(1.2); hero.ctl=true; hero.to("move"); G.save()
	if a.id!="gate2": ui.toast("Открыт короткий путь")
func light(id:String,on:bool)->void:
	var b:Dictionary=braz[id]; if b.has("lamp"): b.lamp.on=1.0 if on else 0.0
	if on and not b.has("fx") and DisplayServer.get_name()!="headless": b.fx=flame(b.p+Vector3.UP*1.02)
	if b.has("fx"): b.fx.visible=on
	if on and not orins[id].has("rig"): var r:=npc("orin",orins[id].p,orins[id].yaw,"Sit_Floor_Idle"); r.st_idle=0.0; orins[id].rig=r; r.biwa()
	if orins[id].has("rig"): orins[id].rig.visible=on
func flame(p:Vector3)->Node3D:
	var g:=GPUParticles3D.new(); g.amount=46; g.lifetime=.9; g.preprocess=1; var m:=ParticleProcessMaterial.new(); m.emission_shape=ParticleProcessMaterial.EMISSION_SHAPE_SPHERE; m.emission_sphere_radius=.17; m.gravity=Vector3(0,1.7,0); m.initial_velocity_max=.35; m.scale_min=.6; m.scale_max=1.5; m.color=Color(1,.45,.12)*2.4; var c:=Curve.new(); c.add_point(Vector2(0,.5)); c.add_point(Vector2(.25,1)); c.add_point(Vector2(1,0)); var ct:=CurveTexture.new(); ct.curve=c; m.scale_curve=ct; g.process_material=m; g.draw_pass_1=Fx.q("flame",Vector2(.26,.42)); add_child(g); g.position=p; g.visibility_range_end=70; return g
func ignite(id:String)->void:
	hero.ctl=false; hero.mv=Vector3.ZERO; hero.to("cut"); hero.rig.play("Interact",PackedVector2Array(),.15); await wait(.7); G.s.lit.append(id); light(id,true); Snd.at("ignite",braz[id].p,2); Fx.embers(braz[id].p+Vector3.UP*1.1,90,.3); ui.zone("Огонь разожжён",""); hero.ctl=true; hero.to("move"); G.s.at=id; restore(); G.save()
func restore()->void: hero.hp=hero.hpmax; hero.stam=G.stmax(); G.s.gourds=gourd_max(); hero.rig.set_param("blood",0.0); G.changed.emit()
func gourd_max()->int: return 3+int(G.s.flags.get("seeds",0))
func rest(id:String)->void:
	var o:Dictionary=braz[id].o; hero.ctl=false; hero.lock=null; hero.to("rest"); hero.mv=Vector3.ZERO; hero.yaw=atan2(o.x-hero.global_position.x,-o.y-hero.global_position.z); hero.rig.st_act=0.0; hero.rig.play("Sit_Floor_Down",PackedVector2Array(),.2,{"hold":true}); G.s.at=id; Snd.at("cloth",hero.global_position,-4); await ui.dim(.75,.7)
	restore(); revive_all(); G.save(); smith_state(); await ui.dim(0.0,.7); if G.s.items.get("seed",0)>int(G.s.flags.get("seeds",0)): G.s.flags["seeds"]=G.s.items.seed; G.s.gourds=gourd_max(); ui.toast("Семя вспыхнуло в огне. Горлянка вместит на глоток больше"); G.save()
	ui.rest_menu(id)
func stand()->void:
	hero.rig.play("Sit_Floor_StandUp",PackedVector2Array([Vector2(0,0),Vector2(.8,1)]),.1); await wait(.7); hero.rig.st_act=.22; hero.to("move"); hero.ctl=true; G.save(); G.changed.emit()
func revive_all()->void: for id in foes: foes[id].renew()
func travel(id:String)->void: await ui.fade(1.0,.8); G.s.at=id; hero.rig.st_act=.22; respawn_place(); hero.ctl=true; G.save(); air.apply(-hero.global_position.z,hero.global_position,true); ui.fade(0.0,.8)
# ---------- разговоры
func talk(L:Array,voice:="")->void: # [имя, фразы…]
	hero.ctl=false; hero.mv=Vector3.ZERO; if hero.st!="rest": hero.to("cut")
	for i in range(1,L.size()): Snd.ui("%s_%d"%[voice,randi()%4],-6) if voice!="" else null; await ui.say(L[0],L[i])
	ui.say_end(); if hero.st!="rest": hero.ctl=true; hero.to("move")
func talk_orin(id:String)->void:
	var k:=""; var L:=[["rope",G.s.items.has("rope")],["temple","b4" in G.s.lit],["bride",G.flag("dead_bride")],["guard",G.flag("dead_guard")],["first",true]]
	for q in L:
		if q[1] and not G.flag("o_"+q[0]) and k=="" and (q[0]!="first" or true): k=q[0]
	if not G.flag("o_first"): k="first"
	if k=="": var n:=int(G.s.flags.get("o_n",0)); k="again%d"%(n%3+1); G.s.flags["o_n"]=n+1
	else: G.setf("o_"+k)
	await talk(Lore.ORIN[k],"v_orin")
func smith_state()->void:
	for a in acts: if a.get("need","")=="smith" and a.has("node"): a.node.visible=not a.id in G.s.taken and G.flag("smith")
	if gendzo: gendzo.visible=not (G.flag("smith") and G.flag("dead_bride")); if not G.flag("smith") and "b4" in G.s.lit: G.setf("smith_lost")
func talk_gendzo()->void:
	var k:="wait"
	if G.flag("smith_lost"): k="lost"
	elif G.s.items.has("hammer") and not G.flag("smith"): k="hammer"; G.setf("smith"); G.s.ore+=2; smith_state()
	elif G.flag("smith"): k="after"
	elif not G.flag("g_first"): k="first"; G.setf("g_first")
	await talk(Lore.GEN[k],"v_gen"); G.save(); if k!="lost": ui.smith()
func up_cost(wp:String)->Array: var n:int=G.s.up[wp]; return [[1,1,2,2,3][n],60+70*n] if n<5 else []
func can_up(wp:String)->String:
	var n:int=G.s.up[wp]; if n>=5: return "Лучше уже не станет"
	if n>=2 and not G.flag("smith"): return "Дальше нужен молот Гэндзо"
	var c:=up_cost(wp); if G.s.ore<c[0]: return "Не хватает тамахаганэ"
	return "Не хватает отголосков" if G.s.echo<c[1] else ""
func do_up(wp:String)->bool:
	if can_up(wp)!="": return false
	var c:=up_cost(wp); G.s.ore-=c[0]; G.s.echo-=c[1]; G.s.up[wp]+=1; Snd.ui("anvil",0); G.save(); G.changed.emit(); return true
func do_level(k:String)->bool:
	var c:=G.cost(); if G.s.echo<c or G.s.lvl[k]>=20: return false
	G.s.echo-=c; G.s.lvl[k]+=1; hero.hpmax=G.hpmax(); hero.hp=hero.hpmax; hero.stam=G.stmax(); Snd.ui("level",-2); G.save(); G.changed.emit(); return true
# ---------- события боя
func on_ev(n:String,o:Dictionary)->void:
	match n:
		"foe_hit": if o.f==boss: ui.boss_hit(o.d)
		"harm": ui.hurt(o.d)
func on_kill(f:Foe)->void:
	var e:int=f.d.echo; if e>0: G.s.echo+=e; G.s.echo_total+=e; ui.echo_gain(e); soul(f)
	if f.kind=="hollow" and not "o_"+f.id in G.s.taken: G.s.taken.append("o_"+f.id); get_tree().create_timer(1.6,false).timeout.connect(give.bind("ore"))
	if f is Boss: boss_dead(f)
	G.changed.emit()
func soul(f:Foe)->void: # отголосок летит к герою
	var m:=MeshInstance3D.new(); m.mesh=Fx.q("dot",Vector2(.16,.16)); m.material_override=Mats.sm("fx_glint",{"col":Color(.5,.78,1),"t":.35}); add_child(m); var a:=f.chest(); m.global_position=a; var tw:=m.create_tween(); tw.tween_interval(.35); tw.tween_method(func(v:float): if is_instance_valid(m): m.global_position=a.lerp(hero.chest(),v*v)+Vector3.UP*sin(v*PI)*.9,0.0,1.0,.8); tw.tween_callback(func(): m.queue_free(); Snd.ui("echo",-10))
func on_death(why:String)->void:
	while mode=="cut" and not ended: skip=true; await get_tree().process_frame # погиб во время сцены: досматриваем её мгновенно
	if mode!="play": return
	mode="dead"; G.s.deaths+=1; hero.crack(); var p:=hero.safe if why in ["fall","water"] else hero.global_position; if hero.safe==Vector3.ZERO: p=hero.global_position
	G.s.lost={"x":p.x,"y":p.y,"z":p.z,"n":int(G.s.echo)} if G.s.echo>0 else null; G.s.echo=0; G.save(); Snd.music("",1.0); Snd.ui("death_bell",0); ui.prompt(""); await ui.death(); await reborn()
func reborn()->void:
	if boss: boss_reset()
	revive_all(); G.s.gourds=gourd_max(); hero.refresh(true); hero.equip(G.s.weapon); respawn_place(); place_lost(); play(); G.save()
func place_lost()->void:
	if lost_n: lost_n.queue_free(); lost_n=null
	if G.s.lost==null: return
	lost_n=Node3D.new(); add_child(lost_n); lost_n.position=Vector3(G.s.lost.x,G.s.lost.y,G.s.lost.z); if DisplayServer.get_name()=="headless": return
	var g:=flame(Vector3.ZERO); g.reparent(lost_n,false); g.position=Vector3.UP*.35; var m:ParticleProcessMaterial=g.process_material; m.color=Color(.30,.62,1.0)*2.4; var l:=OmniLight3D.new(); l.light_color=Color(.4,.65,1); l.light_energy=1.6; l.omni_range=5; l.position.y=.6; lost_n.add_child(l)
# ---------- боссы
func boss_begin(b:Boss)->void:
	boss=b; var o:Dictionary=b.get_meta("o"); arena=b.arena; arena_r=o.r; set_wall(true); hero.lock=null; Snd.music("",1.0)
	for f in foes.values(): if not f.dead and (f.active or f.ally_t>0): f.renew() # погоня остаётся за чертой
	if not G.flag("seen_"+b.id) and not G.args.has("nocut"): G.setf("seen_"+b.id); await boss_intro(b)
	elif b.kind=="bride": b.hid=false; b.fade(false)
	else: b.rig.play("Sit_Floor_StandUp",PackedVector2Array(),.1); b.to("cut"); await wait(1.0)
	if b!=boss or hero.dead: return
	b.start(); ui.boss(b); Snd.music(b.d.mus,.6,-4.0)
func boss_reset()->void:
	boss.renew(false); boss=null; arena_r=0; ui.boss(null); set_wall(false); w.bride_on=1.0; storm(false,true)
func boss_phase(b:Boss)->void: Snd.music(b.d.mus+"2",.8,-3.0); ui.boss_phase()
func boss_dead(b:Boss)->void:
	G.setf("dead_"+b.id); ui.boss(null); Snd.music("",2.5); set_wall(false); boss=null; arena_r=0; storm(false); G.save()
	match b.id:
		"guard": await wait(3.2); ui.banner("Страж опустил меч"); give("seal")
		"bride": await wait(3.2); ui.banner("Вода отпустила её"); give("comb"); smith_state()
		"last": last_scene(b); return
	await wait(1.0); G.save()
func douse(on:bool)->void: create_tween().tween_property(w,"bride_on",0.0 if on else 1.0,.8 if on else 2.5); air.over={"L":Color(.42,.62,.85),"Le":2.0,"ae":1.15,"amb":Color(.15,.28,.40),"fc":Color(.026,.050,.072),"hor":Color(.07,.12,.16),"vd":.012,"mist":.10,"exp":1.30,"fd":.014}; create_tween().tween_property(air,"overw",1.0 if on else 0.0,1.0)
func storm(on:bool,snap:=false)->void:
	air.over={"L":Color(.62,.66,.85),"Le":.9,"ae":.75,"hor":Color(.30,.28,.34),"glow":Color(.35,.18,.12),"fc":Color(.15,.15,.20),"fd":.030,"vd":.030,"wind":Vector4(1,.3,1.8,2.2),"exp":1.15,"flake":1.0}
	if snap: air.overw=0.0
	else: create_tween().tween_property(air,"overw",1.0 if on else 0.0,2.0)
# ---------- сцены
func wait(s:float)->void:
	var e:=0.0
	while e<s and not (skip and cam.cine): await get_tree().process_frame; if not get_tree().paused: e+=get_process_delta_time()
func shot(a:Vector3,b:Vector3,la:Vector3,lb:Vector3,d:float,f0:=48.0,f1:=48.0)->void:
	if cam.global_position.distance_to(a)>35 and air: air.apply(-a.z,a,true) # монтажная склейка: воздух нового места сразу
	cam.cine=true; var tw:=create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT); tw.tween_method(func(v:float): cam.global_transform=Transform3D(Basis(),a.lerp(b,v)).looking_at(la.lerp(lb,v),Vector3.UP); cam.c.fov=lerpf(f0,f1,v),0.0,1.0,d); await wait(d); tw.kill()
func cine(on:bool)->void:
	skip=false; cam.cine=on; hero.ctl=not on; hero.lock=null; ui.bars(on); ui.hud(not on)
	if on: hero.to("cut"); hero.mv=Vector3.ZERO; hero.rig.stop(.2)
	else:
		if not hero.dead: hero.to("move")
		cam.c.transform=Transform3D(); cam.snap()
func ground(x:float,y:float,h:float)->Vector3: return Vector3(x,w.h(x,-y)+h,-y)
func intro()->void:
	mode="cut"; hero.visible=true; hero.set_physics_process(true); cine(true); ui.fade(1.0,0); Snd.music("intro",1.0,-6)
	ui.fade(0,2.5); ui.line(Lore.INTRO[0]); await shot(ground(-7,476,5),ground(-4,482,4),Vector3(0,93,-515),Vector3(0,94,-515),6.0,46,40)
	ui.line(Lore.INTRO[1]); await shot(ground(5,412,3.2),ground(2,414,2.6),ground(-6,437,4),ground(-6,437,3.6),4.0)
	ui.line(Lore.INTRO[2]); foes["e1"].visible=true; await shot(ground(3.5,52.5,2.6),ground(4.2,55.0,2.0),ground(9,64,1.0),ground(10,66,.9),7.0)
	hero.rig.st_act=0.0; hero.rig.play("Lie_Down",PackedVector2Array([Vector2(0,.98),Vector2(9,.99)]),.01,{"hold":true}); hero.global_position=ground(0,-3.4,.05); hero.yaw=PI; ui.line(Lore.INTRO[3]); shot(ground(2.2,-1.0,.7),ground(1.6,-.4,1.1),ground(0,-3.2,.2),ground(0,-3.0,1.0),6.5,42,46); await wait(1.8); hero.rig.play("Lie_StandUp",PackedVector2Array(),.3); Snd.at("rise",hero.global_position); await wait(3.2); hero.rig.st_act=.22; ui.line(""); cine(false)
func boss_intro(b:Boss)->void:
	mode="cut"; cine(true); var p:=b.global_position; var f:=Vector3(0,0,1); b.to("cut")
	match b.kind:
		"guard":
			await shot(p+Vector3(2.6,.9,5.5),p+Vector3(1.6,1.0,3.6),p+Vector3(0,1.0,0),p+Vector3(0,1.2,0),3.0,44,38); b.rig.play("Sit_Floor_StandUp",PackedVector2Array([Vector2(0,0),Vector2(2.2,1)]),.1); Snd.at("rise",p,2,1.3); await shot(p+Vector3(1.6,1.0,3.6),p+Vector3(-1.4,.7,4.6),p+Vector3(0,1.2,0),p+Vector3(0,2.0,0),2.6,38,46); b.rig.add={"spine":[Vector3.RIGHT,30],"head":[Vector3.RIGHT,18]}; ui.sub(b.title,"Опять ты… Нет. Не помню.",2.6); await wait(2.4); b.rig.add={}
		"bride":
			await shot(p+Vector3(-5,1.5,9),p+Vector3(-3,1.2,7),p+Vector3(0,.6,0),p+Vector3(0,1.4,0),2.6,46,42); b.hid=false; b.fade(false); Snd.at("emerge",p,2); Fx.splash(p,3.0); w.ripple(p,3.0); b.rig.play("Spellcast_Raise",PackedVector2Array([Vector2(0,0),Vector2(1.2,.35),Vector2(3.0,.9)]),.2); await shot(p+Vector3(1.4,1.6,4.6),p+Vector3(.8,1.9,3.2),p+Vector3(0,1.6,0),p+Vector3(0,2.0,0),3.0,42,38); ui.sub(b.title,"Ты пришёл. Весь мокрый. Все, кто приходит, уже мокрые.",3.4); await wait(3.0)
		"last":
			ui.line(Lore.PRE[1]); await shot(p+Vector3(0,2.6,9),p+Vector3(0,1.4,4.5),p+Vector3(0,1.4,-3),p+Vector3(0,1.0,0),4.4,50,40); ui.line(""); ui.sub(b.title,"Она уснула. Не шуми.",2.6); await wait(2.4); b.rig.play("Sit_Floor_StandUp",PackedVector2Array([Vector2(0,0),Vector2(1.8,1)]),.1); await shot(p+Vector3(1.8,1.1,3.2),p+Vector3(1.0,1.6,2.6),p+Vector3(0,1.2,0),p+Vector3(0,1.65,0),2.6,40,36); ui.sub(b.title,"Ещё один отец. Или всё тот же.",2.8); await wait(2.6)
	b.rig.idle=b.d.idle; b.rig.st_idle=.4; cam.yaw=atan2(hero.global_position.x-p.x,hero.global_position.z-p.z); hero.yaw=cam.yaw+PI; cine(false); mode="play"
func last_scene(b:Boss)->void: # он садится, выбор за игроком
	b.dying_stop=true; await wait(1.6); if ended: return
	b.rig.play("Sit_Floor_Down",PackedVector2Array(),.5,{"hold":true}); b.rig.st_act=0.0; await wait(1.6); ui.sub("Тот, кто остался","Тогда решай ты.",3.0); await wait(3.0); ui.sub("Судзу","Пап? Старик проснулся?",3.6); Snd.ui("suzu_6",0); await wait(2.0); choice()
func choice()->void:
	choice_acts(bosses["last"].global_position); G.setf("choice"); G.save(); Snd.music("choice",3.0,-8)
func choice_acts(p:Vector3)->void: acts.append({"t":"bell","p":ground(0,511.6,0),"r":3.0,"lab":"Ударить в колокол"}); acts.append({"t":"sit","p":p,"r":2.4,"lab":"Опустить клинок и сесть"})
func finish(k:String)->void:
	if ended: return
	ended=true; G.s.ended=k; hero.rig.set_param("blood",0.0); mode="cut"; cine(true); near_={}; ui.prompt(""); G.save(); var c:=Vector3(0,0,-515); c.y=w.h(0,-511)+1.0
	if k=="bell":
		await ui.fade(1.0,1.0); hero.global_position=ground(0,511.4,.05); hero.yaw=PI; air.overw=0; if G.flag("smith"): gendzo.visible=true; gendzo.position=ground(2.7,508.4,.08); gendzo.rotation.y=PI-.35; gendzo.idle="Idle"; Cast.relaxed(gendzo)
		ui.fade(0,1.0); hero.rig.play("2H_Melee_Attack_Slice",PackedVector2Array([Vector2(0,0),Vector2(1.6,.26),Vector2(1.8,.45),Vector2(3.6,.95)]),.2,{"hold":true}); shot(c+Vector3(5.5,.8,8.5),c+Vector3(4.6,1.2,7.2),c+Vector3(0,2.2,1),c+Vector3(0,3.4,0),4.0,44,46); await wait(1.7); Snd.ui("great_bell",4); bell_v=5.0; cam.shake(.8); Fx.ring(c+Vector3.UP,24,Color(1,.8,.5),3.0); Snd.music("end_bell",1.0,-5); await wait(3.0)
		ui.line(Lore.BELL[0]); await shot(ground(0,500,8),ground(0,470,22),ground(0,515,8),ground(0,515,6),7.0,50,56); 
		for q in ["e41","e33","e5"]: if foes.has(q): foes[q].renew(); foes[q].visible=true
		var gd:=[]; for i in 6: var r:=npc(["foot","yari","foot","hollow","archer","foot"][i],ground(5.5+[-1.5,1.6,4,2.2,-3,6][i],62+[2,3.5,0,6,4,5][i],0),PI*.5+[.3,-.4,-.1,-.2,.5,-.3][i],"Idle"); r.idle_t=i*.7; Cast.relaxed(r); gd.append(r); actors.append(r); r.tick(1.0); r.set_param("ghost",.6)
		ui.line(Lore.BELL[1]); bow_all(gd); await shot(ground(-3,57,2.0),ground(-1,58.5,1.7),ground(8,65,1.0),ground(8,65,1.1),7.5,48,44)
		var s:=npc("suzu",ground(-.72,508.75,.08),PI-.1,"Idle"); actors.append(s); s.tick(1.0); hero.global_position=ground(0,509,.05); hero.yaw=PI; hero.rig.stop(.01); ui.line(Lore.BELL[2]); await shot(ground(-2.4,504.5,1.5),ground(-1.6,505.2,1.2),ground(.5,509.4,1.0),ground(.5,509.4,1.1),6.5,40,36); create_tween().tween_method(func(v): s.set_param("dissolve",v); hero.rig.set_param("dissolve",v),0.0,1.0,3.0); await wait(2.6)
		for r in gd: r.queue_free()
		hero.visible=false; s.visible=false
		if gendzo: gendzo.visible=false
		bosses["last"].visible=false; if sitter: sitter.visible=false
		footprints(); ui.line(Lore.BELL[3]); air.over={"exp":1.45,"glow":Color(1,.6,.3),"hor":Color(1,.72,.5),"mid":Color(.45,.45,.6)}; create_tween().tween_property(air,"overw",1.0,4.0); await shot(ground(-4,494,2.2),ground(-2.4,490,4.6),ground(0,503,.2),ground(0,512,2.2),9.0,46,50); s.queue_free()
	else:
		var b:Boss=bosses["last"]; var p:=b.home; await ui.fade(1.0,1.0); b.visible=false; if sitter: sitter.visible=false
		hero.global_position=p; hero.yaw=0.0; air.overw=0; hero.rig.st_act=0.0; hero.rig.play("Sit_Floor_Down",PackedVector2Array([Vector2(0,0),Vector2(3.0,1)]),.01,{"hold":true}); Snd.music("end_sit",1.5,-6); ui.fade(0,1.5); ui.line(Lore.SIT[0]); await shot(p+Vector3(2.6,1.7,4.2),p+Vector3(1.9,1.1,3.4),p+Vector3(0,1.2,0),p+Vector3(0,.8,0),5.5,44,40)
		var s:=npc("suzu",p+Vector3(.52,0,.10),-.25,"Sit_Floor_Idle"); s.st_idle=0.0; actors.append(s); s.tick(1.0); s.set_param("ghost",.35); ui.line(Lore.SIT[1]); await shot(p+Vector3(-1.6,1.0,2.6),p+Vector3(-1.1,.95,2.2),p+Vector3(.2,.7,0),p+Vector3(.2,.7,0),6.0,38,34); ui.line(Lore.SIT[2]); await shot(ground(-8,246,3.2),ground(-6,247,3.0),ground(4,262,2),ground(6,264,2),6.5,50,48)
		hero.rig.play("Sit_Floor_Idle",PackedVector2Array(),.01,{"loop":true}); ui.line(Lore.SIT[3]); await shot(p+Vector3(0,2.6,9),p+Vector3(0,1.4,4.5),p+Vector3(0,1.4,-3),p+Vector3(0,1.0,0),9.0,50,40)
	ui.line(""); await ui.fade(1.0,3.0); await ui.credits(k); get_tree().reload_current_scene()
func bow_all(L:Array)->void:
	await wait(2.0); var e:=0.0
	while e<4.0: await get_tree().process_frame; var dt:=get_process_delta_time(); e+=dt; var k:=smoothstep(0,1.4,e)*(1-smoothstep(3.0,4.0,e)); for r in L: if is_instance_valid(r): r.add={"spine":[Vector3.RIGHT,34*k],"chest":[Vector3.RIGHT,16*k],"head":[Vector3.RIGHT,12*k]}
func footprints()->void:
	for i in 26:
		for q in [[.0,.42,.23],[.66,.26,.14]]:
			var m:=MeshInstance3D.new(); var pm:=PlaneMesh.new(); pm.size=Vector2(q[2],q[1]); m.mesh=pm; m.material_override=Mats.sm("print",{}); add_child(m); m.position=ground(q[0]+(.11 if i%2 else -.11),496+i*.62,.025)
