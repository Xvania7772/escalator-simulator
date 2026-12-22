class_name Shot extends Node3D
## Летящее: стрела, водяной гребень, огненная дуга.
var by:Fighter; var v:=Vector3.ZERO; var life:=4.0; var kind:=""; var dmg:=20.0; var done:=false; var w:=.1; var m:MeshInstance3D; var g:=0.0; var tt:=0.0; var had:=[]
static func mk(by_:Fighter,k:String,p:Vector3,vel:Vector3,dm:float,o:={})->Shot:
	var s:=Shot.new(); s.by=by_; s.kind=k; s.v=vel; s.dmg=dm; s.life=o.get("life",3.0); s.w=o.get("w",.1); s.g=o.get("g",0.0); Game.me.add_child(s); s.global_position=p
	match k:
		"arrow": var a:=Cast.weapon("arrow"); s.add_child(a); a.rotation.x=PI/2; a.position.z=-.45
		"wave": s.m=World.piece("fx_wave") if false else MeshInstance3D.new(); var pm:=PlaneMesh.new(); pm.size=Vector2(s.w*2.0,1.5); pm.subdivide_width=24; pm.subdivide_depth=10; s.m.mesh=pm; s.m.material_override=Mats.sm("wave",{}); s.m.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; s.add_child(s.m)
		"arc": s.m=MeshInstance3D.new(); var qm:=PlaneMesh.new(); qm.size=Vector2(s.w*2.4,s.w*1.3); s.m.mesh=qm; s.m.material_override=Mats.sm("arc",{}); s.m.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; s.add_child(s.m); s.m.rotation.z=o.get("roll",0.0); var l:=OmniLight3D.new(); l.light_color=Color(1,.45,.12); l.light_energy=2.2; l.omni_range=6; s.add_child(l)
	s.look_at(p+vel.normalized(),Vector3.UP); s.rotate_object_local(Vector3.UP,PI); return s
static func arrow(by_:Fighter,t:Fighter)->void:
	var p:=by_.global_position+Vector3.UP*1.42+by_.fwd()*.5; var q:=t.global_position+Vector3.UP*1.05; var d:=p.distance_to(q); var sp:=23.0; var lead:=t.velocity*d/sp*.55; lead.y=0; q+=lead; mk(by_,"arrow",p,(q-p).normalized()*sp+Vector3.UP*d/sp*1.5,by_.atk.get("dmg",20.0),{"g":3.0})
func _physics_process(dt:float)->void:
	if done: return
	life-=dt; tt+=dt; if life<=0: queue_free(); return
	var a:=global_position; v.y-=g*dt; var b:=a+v*dt
	if kind=="arrow": look_at(b,Vector3.UP); rotate_object_local(Vector3.UP,PI)
	else: b.y=lerpf(b.y,(maxf(World.me.water,World.me.h(b.x,b.z)) if kind=="wave" else World.me.h(b.x,b.z)+.85),.3)
	if kind=="wave" and fmod(tt,.12)<dt: World.me.ripple(b,1.4); Fx.splash(b,.6)
	for f in by.foes() if is_instance_valid(by) else []:
		var c0:Vector3=f.global_position+Vector3.UP*.3; var c1:Vector3=f.global_position+Vector3.UP*(f.tall-.2); var hit:=false
		if kind=="arrow": var q:=Geometry3D.get_closest_points_between_segments(a,b,c0,c1); hit=q[0].distance_to(q[1])<f.rad+.05
		else: var r:Vector3=f.global_position-b; r.y=0; var n:=v.normalized(); hit=absf(r.dot(n))<.45+f.rad and absf(r.dot(Vector3(-n.z,0,n.x)))<w+f.rad and absf(f.global_position.y-b.y)<1.6
		if hit and not f in had:
			var r:String=f.hurt({"from":by,"dmg":dmg,"poise":dmg,"pos":b if kind=="arrow" else f.chest(),"dir":Vector3(v.x,0,v.z).normalized(),"kind":"arrow" if kind=="arrow" else "light","push":2.0 if kind=="arrow" else 4.0,"gb":0.0,"fire":kind=="arc"})
			had.append(f)
			if kind=="arrow" and r in ["hit","block","parry"]: done=true; queue_free(); return
			if kind=="arrow": had.erase(f)
			if r=="parry": Fx.ring(b,2.0,Color(.7,.8,1),.4); queue_free(); return
	if kind=="arrow":
		var q:=PhysicsRayQueryParameters3D.create(a,b,5); var h:=get_world_3d().direct_space_state.intersect_ray(q); if h: global_position=h.position; done=true; Snd.at("arrow_hit",h.position,-4); get_tree().create_timer(6).timeout.connect(queue_free); return
	global_position=b
