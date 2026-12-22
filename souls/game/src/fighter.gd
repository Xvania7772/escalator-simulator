class_name Fighter extends CharacterBody3D
## Общее для игрока и врагов: тело, след клинка, урон, стойкость, остановка кадра.
var rig:Rig; var hp:=100.0; var hpmax:=100.0; var poise:=60.0; var poisemax:=60.0; var poise_t:=0.0; var st:="move"; var t:=0.0; var yaw:=0.0; var mv:=Vector3.ZERO; var vy:=0.0; var stop:=0.0; var inv:=0.0; var rad:=.36; var tall:=1.75; var team:=0; var dead:=false; var atk:={}; var seg:=0; var done:=[]; var blades:=[]; var tgt:Fighter; var push:=Vector3.ZERO; var air_t:=0.0; var fall_y:=0.0; var trail:=[]; var title:=""; var evi:=0; var scale_k:=1.0; var bound:=true; var steps:=0.0; var stepi:=0; var foley:="cloth"
static var all:Array[Fighter]=[]
func _init()->void: collision_layer=2; collision_mask=1; floor_snap_length=.45; floor_max_angle=deg_to_rad(52); floor_stop_on_slope=true
func body(model:String,k:=1.0)->void:
	scale_k=k; rig=Rig.new(); add_child(rig); rig.setup(model); rig.scale=Vector3.ONE*k; var c:=CollisionShape3D.new(); var s:=CapsuleShape3D.new(); s.radius=rad; s.height=tall; c.shape=s; c.position.y=tall*.5+.02; add_child(c)
func _enter_tree()->void: all.append(self)
func _exit_tree()->void: all.erase(self)
func arm(right:String,left:="")->void:
	blades.clear(); var W:Dictionary=Cast.info(); rig.attach(Cast.weapon(right)); var i:Dictionary=W[right]; blades.append({"n":rig.weapon_r,"a":float(i.base),"b":float(i.tip),"s":"r","p":[]})
	if left!="": rig.attach(Cast.weapon(left),true); i=W[left]; blades.append({"n":rig.weapon_l,"a":float(i.base),"b":float(i.tip),"s":"l","p":[]})
	elif rig.weapon_l: rig.weapon_l.get_parent().queue_free(); rig.weapon_l=null
	for q in trail: q.queue_free()
	trail.clear()
	for b in blades: var tr:=Trail.new(); Game.me.add_child(tr) if Game.me else add_child(tr); trail.append(tr)
func fwd()->Vector3: return Vector3(sin(yaw),0,cos(yaw))
func chest()->Vector3: return global_position+Vector3(0,tall*.62,0)
func face(p:Vector3,rate:float,dt:float)->void:
	var d:=p-global_position; if d.x*d.x+d.z*d.z>.0004: yaw=rotate_toward(yaw,atan2(d.x,d.z),rate*dt)
func ang(p:Vector3)->float: var d:=p-global_position; return absf(angle_difference(yaw,atan2(d.x,d.z)))
func flat(p:Vector3)->float: return Vector2(p.x-global_position.x,p.z-global_position.z).length()
func to(s:String)->void: st=s; t=0.0; if s!="atk": end_trail(); atk={}
# ---------- удар
func begin(a:Dictionary,fin:=.09)->void:
	atk=a; st="atk"; t=0.0; seg=-1; evi=0; done.clear(); rig.play(a.c,a.k,a.get("fin",fin),{"hold":true,"out":.2}); for b in blades: b.p=[]
	if a.kind in ["heavy","grab"] and a.wind>=.7: warn(a)
func warn(_a:Dictionary)->void: pass
func power()->float: return 1.0
func uses(b:Dictionary)->bool: return atk.w=="both" or atk.w==b.s
func tick_atk(dt:float)->void:
	if tgt and is_instance_valid(tgt) and t<atk.turn and not tgt.dead: face(tgt.global_position,atk.get("rate",7.0),dt)
	var l:Array=atk.lunge; mv=mv.move_toward(Vector3.ZERO,dt*26)
	if t>=l[0] and t<l[1]:
		var sp:float=l[2]
		if tgt and is_instance_valid(tgt): var gap:=flat(tgt.global_position)-rad-tgt.rad; sp*=clampf((gap-.25)/.8,0,1) if l[2]>0 else 1.0
		mv=fwd()*sp
	var ev:Array=atk.get("ev",[])
	while evi<ev.size() and t>=ev[evi][0]: evi+=1; event(ev[evi-1][1])
	if atk.is_empty() or st!="atk": return
	var on:Array=atk.on; var act:=-1
	for i in on.size(): if t>=on[i][0] and t<on[i][1]: act=i
	if act!=seg:
		if act>=0: done.clear(); Snd.at(atk.snd,global_position+Vector3.UP*1.2,atk.get("vol",0.0),scale_k); rustle()
		seg=act
	for i in blades.size():
		var b:Dictionary=blades[i]; var x:Transform3D=b.n.global_transform; var A:=x*Vector3(0,b.a,0); var B:=x*Vector3(0,b.b,0)
		if team==0: A=A.lerp(chest(),.55) # в упор клинок не должен проходить за спиной врага
		if act>=0 and uses(b):
			trail[i].push((x*Vector3(0,b.a,0)).lerp(B,.25),B,atk.get("tc",tcol()),b.n,lerpf(b.a,b.b,.25),b.b); if b.p.size()==2: sweep(b.p[0],b.p[1],A,B)
		b.p=[A,B]
	if act>=0 and atk.has("body"): # удар телом или ногой
		for f in foes(): if not f in done and flat(f.global_position)<atk.body+f.rad and ang(f.global_position)<1.1: land(f,f.chest())
func tcol()->Color: return Color(.75,.82,.95)
func foes()->Array: return all.filter(func(f): return f.team!=team and not f.dead)
func sweep(a0:Vector3,b0:Vector3,a1:Vector3,b1:Vector3)->void:
	for f in foes():
		if f in done or absf(f.global_position.y-global_position.y)>3.5 or flat(f.global_position)>b0.distance_to(a0)+4.0: continue
		var c0:Vector3=f.global_position+Vector3(0,f.rad,0); var c1:Vector3=f.global_position+Vector3(0,f.tall-f.rad*.4,0); var n:=clampi(int(b0.distance_to(b1)/.22)+1,1,10); var r:float=f.rad+.07*scale_k
		for i in n+1:
			var u:=float(i)/n; var q:=Geometry3D.get_closest_points_between_segments(a0.lerp(a1,u),b0.lerp(b1,u),c0,c1)
			if q[0].distance_to(q[1])<r:
				if clear(q[0]): land(f,q[0])
				break
func clear(p:Vector3)->bool: # не бьём сквозь стены
	var q:=PhysicsRayQueryParameters3D.create(chest(),p,4); return get_world_3d().direct_space_state.intersect_ray(q).is_empty()
func land(f:Fighter,p:Vector3)->void:
	done.append(f); var h:={"from":self,"dmg":atk.dmg*power(),"poise":atk.poise*power_p(),"pos":p,"dir":(f.global_position-global_position).normalized(),"kind":atk.kind,"push":atk.push,"gb":atk.get("gb",0.0),"fire":atk.get("fire",false)}
	var r:=f.hurt(h); struck(f,r,h)
func power_p()->float: return 1.0
func struck(_f:Fighter,r:String,h:Dictionary)->void:
	if r=="hit": stop=.06 if h.kind=="light" else .10
	elif r=="block": stop=.05
func hurt(_h:Dictionary)->String: return ""
func event(_n:String)->void: pass
func end_trail()->void: for q in trail: q.stop()
func rustle()->void: pass
# ---------- движение
func gravity_move(dt:float)->void:
	if is_on_floor(): vy=-2.0; if air_t>.45: landed(); 
	if is_on_floor(): air_t=0.0; fall_y=global_position.y
	else: vy-=22.0*dt; air_t+=dt
	push=push.move_toward(Vector3.ZERO,dt*maxf(6.0,push.length()*7.0)); var v:=mv+push; var w:=World.me
	if w:
		for f in all: # тела не проходят друг сквозь друга
			if f!=self and not f.dead and st!="crit" and f.st!="crit": 
				var d:=global_position-f.global_position; if absf(d.y)<2.0: d.y=0; var g:=rad+f.rad-d.length(); if g>0: v+=(d.normalized() if d.length()>.01 else Vector3.RIGHT)*g*(14.0 if scale_k<=f.scale_k else 4.0)
		var p:=global_position; var s:=w.sdf(p.x,p.z)
		if s<.30:
			var n:=w.sdf_grad(p.x,p.z); var open:=not bound and w.cliff(p,-n)
			if not open: var o:=v.dot(n); if o<0: v-=n*o
			if not open and s<.15: v+=n*(.15-s)*9.0
	var on:=is_on_floor(); velocity=Vector3(v.x,vy,v.z); move_and_slide(); if scale_k>0: rig.rotation.y=yaw
	if on and is_on_wall() and Vector2(mv.x,mv.z).length()>.4: step_up(Vector3(mv.x,0,mv.z).normalized())
	if stepy!=0.0: stepy=0.0 if stepy>-.004 else stepy*exp(-dt*13.0); rig.position.y=stepy
## Невысокий порог, край мостков: шагнуть наверх
var stepy:=0.0
const STEP:=.64
func step_up(d:Vector3)->void:
	var a:=global_transform; if test_move(a,Vector3.UP*STEP): return
	a.origin.y+=STEP; if test_move(a,d*.28): return
	a.origin+=d*.28; var c:=KinematicCollision3D.new(); if not test_move(a,Vector3.DOWN*(STEP+.1),c) or c.get_normal().y<.7: return
	var r:=STEP-c.get_travel().length(); if r<.03 or r>STEP: return
	global_position=a.origin-Vector3.UP*(STEP-r-.005); stepy=clampf(stepy-r,-STEP,0); rig.position.y=stepy; fall_y=global_position.y
func landed()->void: pass
func surface()->String:
	var p:=global_position; if World.me==null: return "stone"
	if World.me.in_water(p): return "water"
	if p.y>58 or (p.z<-380): return "snow"
	if p.z<-222 and p.z>-332 and p.y>29.7: return "wood"
	return "stone" if World.me.paved(p) else "leaf"
func footsteps(dt:float)->void:
	var sp:=Vector2(velocity.x,velocity.z).length(); if sp<.6 or not is_on_floor(): return
	var ph:=int(rig.phase*2.0); if ph==stepi: return
	stepi=ph; step(surface(),clampf(sp/6.0,.2,1.0))
func step(s:String,v:float)->void:
	Snd.at("step_"+s,global_position,lerpf(-16,-6,v),1.0+(scale_k-1.0)*.6); if s=="water": World.me.ripple(global_position,.5+v*.6); Fx.splash(global_position,.35+v*.4)
	elif s=="snow" and v>.4: Fx.puff(global_position,Color(.85,.9,1),.35)
func base(dt:float)->float: # учёт остановки кадра
	if stop>0: stop-=dt; dt*=.06
	inv=maxf(0,inv-dt); t+=dt; poise_t-=dt; if poise_t<=0 and poise<poisemax: poise=minf(poisemax,poise+poisemax*.35*dt)
	return dt
func late(dt:float)->void:
	var b:=Basis(Vector3.UP,yaw); var v:=Vector3(velocity.x,0,velocity.z)/scale_k; rig.vel=Vector2(-b.x.dot(v),b.z.dot(v)); rig.tick(dt)
