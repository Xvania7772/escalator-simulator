class_name Cam extends Node3D
## Камера за плечом: не проходит сквозь стены, держит цель, дрожит от ударов.
var c:=Camera3D.new(); var yaw:=PI; var pitch:=-.12; var dist:=3.7; var want:=3.7; var who:Player; var piv:=Vector3.ZERO; var trauma:=0.0; var tt:=0.0; var cine:=false; var mouse:=Vector2.ZERO; var lockw:=0.0; var fov:=58.0; var kick:=0.0; var side:=.38; var first:=true; var shape:=SphereShape3D.new()
func _ready()->void: add_child(c); c.far=900; c.near=.06; c.fov=fov; c.current=true; shape.radius=.20; top_level=true
func _unhandled_input(e:InputEvent)->void:
	if e is InputEventMouseMotion and Input.mouse_mode==Input.MOUSE_MODE_CAPTURED: mouse+=e.relative
func shake(v:float)->void: trauma=minf(1.0,trauma+v*G.cfg.shake)
func snap()->void: first=true
func tick(dt:float)->void:
	if who==null or cine: mouse=Vector2.ZERO; _shake(dt); return
	var m=mouse*.0024*G.cfg.sens; mouse=Vector2.ZERO; var st:=Vector2(Input.get_action_strength("lright")-Input.get_action_strength("lleft"),Input.get_action_strength("ldown")-Input.get_action_strength("lup")); m+=st*st.length()*3.0*dt*G.cfg.pads
	if G.cfg.inv: m.y=-m.y
	var goal:=who.global_position+Vector3(0,1.42,0); var t:Fighter=who.lock; lockw=move_toward(lockw,1.0 if t else 0.0,dt*4.0); want=3.7; side=lerpf(.38,.92,lockw)
	if t and is_instance_valid(t):
		var a:=who.global_position; var b:=t.global_position+Vector3(0,t.tall*.55,0); var d:=b-a; d.y=0; var L:=d.length(); var ty:=atan2(-d.x,-d.z); yaw=lerp_angle(yaw,ty,1-exp(-dt*(5.0 if L>1.6 else 1.6)))
		var tp:=clampf(atan2(b.y-goal.y,maxf(L,1.0)+2.6)*.75-.22,-.60,.42); pitch=lerpf(pitch,tp,1-exp(-dt*5.0)); want=clampf(3.7+(t.tall-1.8)*1.1+L*.10,3.7,6.2)
	else: yaw-=m.x; pitch=clampf(pitch-m.y,-1.15,.85)
	if first: piv=goal; first=false
	piv.x=lerpf(piv.x,goal.x,1-exp(-dt*16)); piv.z=lerpf(piv.z,goal.z,1-exp(-dt*16)); piv.y=lerpf(piv.y,goal.y,1-exp(-dt*9))
	var B:=Basis(Vector3.UP,yaw)*Basis(Vector3.RIGHT,pitch); var from:=piv+B.x*side*.6; var to:=B.z*want+B.x*side*.4+Vector3(0,.12,0)
	var q:=PhysicsShapeQueryParameters3D.new(); q.shape=shape; q.transform=Transform3D(Basis(),piv); q.motion=B.x*side*.6; q.collision_mask=4; var ss:=get_world_3d().direct_space_state; var f0:=ss.cast_motion(q)[0]; from=piv+B.x*side*.6*f0; q.transform.origin=from; q.motion=to; var f:=ss.cast_motion(q)[0]; var d1:=want*f; dist=d1 if d1<dist else lerpf(dist,d1,1-exp(-dt*5.0)); dist=clampf(dist,.35,want)
	global_transform=Transform3D(B,from+to*(dist/want)); 
	var w:=World.me
	if w: var gy:=w.h(global_position.x,global_position.z)+.25; if global_position.y<gy: global_position.y=gy
	fov=lerpf(fov,58.0+(6.0 if who.sprinting else 0.0),1-exp(-dt*4.0)); c.fov=fov; who.rig.visible=dist>.75; _shake(dt)
func _shake(dt:float)->void:
	tt+=dt*24.0; trauma=maxf(0,trauma-dt*1.9); var k:=trauma*trauma; c.rotation=Vector3(sin(tt*1.3)+sin(tt*2.1+1.0),sin(tt*1.7+2.0)+sin(tt*.9),sin(tt*1.1+4.0))*k*.022; c.position=Vector3(sin(tt*1.9),cos(tt*1.5),0)*k*.05
func aim()->Vector3: return -global_basis.z
