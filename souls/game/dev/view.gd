extends Node3D
## Листы анимаций: char=hero clips=A,B views=front,side,back n=6 out=dir. Свет студийный.
func _ready()->void:
	var a:Dictionary=G.args; var n:=int(a.get("n","6")); var out:String=a.get("out","/tmp"); var views:Array=a.get("views","front,side").split(","); var H:=float(a.get("h","2.3")); var W:=float(a.get("w","1.9")); var row:=n==1; var rows:=1 if row else views.size(); var cols:=views.size() if row else n
	var e:=Environment.new(); e.background_mode=Environment.BG_COLOR; e.background_color=Color(.17,.18,.20); e.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR; e.ambient_light_color=Color(.6,.68,.8); e.ambient_light_energy=.5; e.tonemap_mode=Environment.TONE_MAPPER_AGX; e.tonemap_exposure=1.3
	if a.has("ssao"): e.ssao_enabled=true; e.ssao_radius=.3
	var w:=WorldEnvironment.new(); w.environment=e; add_child(w)
	for q in [[Vector3(-2,3,4),Color(1,.93,.85),2.6,true],[Vector3(3,2,-3),Color(.6,.78,1),2.2,false]]: var l:=DirectionalLight3D.new(); l.light_color=q[1]; l.light_energy=q[2]; l.shadow_enabled=q[3]; l.directional_shadow_max_distance=30; add_child(l); l.look_at_from_position(q[0],Vector3.ZERO)
	RenderingServer.global_shader_parameter_set("wind",Vector4(1,.3,.25,0))
	var c:=Camera3D.new(); add_child(c); c.current=true; c.projection=Camera3D.PROJECTION_ORTHOGONAL; c.size=H*rows; c.position=Vector3(W*cols*.5-W*.5,H*rows*.5-.12,14); c.far=40
	if a.has("zoom"): var z:Array=a.zoom.split(","); c.projection=Camera3D.PROJECTION_PERSPECTIVE; c.fov=30; c.position=Vector3(float(z[0]),float(z[1]),float(z[2])); c.look_at(Vector3(float(z[0])*float(a.get("tx","1")),float(z[1])+float(a.get("dy","0")),0))
	if a.has("sheet"): # строки — клипы, слева 6 кадров спереди, справа 6 сбоку
		var C:Array=a.sheet.split(","); var N:=6; W=float(a.get("w","1.7")); c.size=H*C.size(); c.position=Vector3(W*N*2*.5-W*.5,H*C.size()*.5-.15,14); var rs:=[]; RenderingServer.render_loop_enabled=false; var kd:String=a.get("char","hero"); var D:Dictionary=Foes.D().get(kd,{})
		for ci in C.size():
			for k in N*2:
				var r:=Rig.new(); add_child(r); r.setup(kd); r.position=Vector3(k*W,(C.size()-1-ci)*H,0); r.rotation_degrees.y=25 if k<N else 90
				if D.has("weapon"): r.attach(Cast.weapon(D.weapon),D.get("left",false)); r.two=D.get("two",false); r.grip_off=D.get("grip",-.20)
				if D.has("weapon2"): r.attach(Cast.weapon(D.weapon2),true)
				if D.is_empty() and a.get("weapon","katana")!="-": Cast.arm_rig(r,kd,a.get("weapon","katana"))
				if a.has("nohand"): r.two=false
				if C[ci]=="2H_Ranged_Aiming": r.bow_w=1.0
				var L:=Rig.dur(C[ci]); r.play(C[ci],PackedVector2Array(),.001,{"hold":true,"to":((k%N)+.5)/N if L>0 else 0.0}); rs.append(r)
			var f:=MeshInstance3D.new(); var pm:=BoxMesh.new(); pm.size=Vector3(W*N*2,.02,1.4); f.mesh=pm; f.position=Vector3(W*(N-.5),(C.size()-1-ci)*H-.01,0); add_child(f)
		for i in int(a.get("pre","40")):
			for r in rs: r.tick(1.0/30)
			await get_tree().process_frame
		RenderingServer.render_loop_enabled=true
		for i in 3: await get_tree().process_frame
		await RenderingServer.frame_post_draw; get_viewport().get_texture().get_image().save_png("%s/sheet_%s%s.png"%[out,kd,a.get("tag","")]); get_tree().quit(); return
	if a.has("crew"): # несколько персонажей рядом: --crew=foot:rusty:Idle,...
		var L:Array=a.crew.split(","); var rs:=[]; RenderingServer.render_loop_enabled=false; W=float(a.get("w","2.2")); c.size=H*views.size(); c.position=Vector3(W*L.size()*.5-W*.5,H*views.size()*.5-.12,14)
		for i in L.size():
			var q:Array=L[i].split(":")
			for v in views.size():
				var r:=Rig.new(); add_child(r); r.setup(q[0]); r.position=Vector3(i*W,(views.size()-1-v)*H,0); r.rotation_degrees.y={"front":0,"side":90,"back":180,"q":35,"qb":145}[views[v]]
				if q[1]!="-": Cast.arm_rig(r,q[0],q[1])
				if q.size()>3: r.attach(Cast.weapon(q[3]),true); r.two=false
				r.play(q[2],PackedVector2Array(),.001,{"loop":true}); if q[2]=="Idle" and q[1]!="-": Cast.relaxed(r)
				rs.append(r); var f:=MeshInstance3D.new(); var pm:=BoxMesh.new(); pm.size=Vector3(W*.96,.02,1.4); f.mesh=pm; f.position=r.position-Vector3(0,.01,0); add_child(f)
		for i in int(a.get("pre","40")):
			for r in rs: r.tick(1.0/30)
			await get_tree().process_frame
		RenderingServer.render_loop_enabled=true
		for i in 3: await get_tree().process_frame
		await RenderingServer.frame_post_draw; get_viewport().get_texture().get_image().save_png("%s/crew.png"%out); get_tree().quit(); return
	for clip in a.get("clips","Idle").split(","):
		var rs:=[]; var L:=Rig.dur(clip); RenderingServer.render_loop_enabled=false
		for v in views.size():
			for k in n:
				var r:=Rig.new(); add_child(r); r.setup(a.get("char","hero")); r.position=Vector3(v*W,0,0) if row else Vector3(k*W,(views.size()-1-v)*H,0); r.rotation_degrees.y={"front":0,"side":90,"back":180,"q":35,"qb":145}[views[v]]; Cast.arm_rig(r,a.get("char","hero"),a.get("weapon","katana")); rs.append([r,k])
				if a.has("relax"): Cast.relaxed(r)
				var f:=MeshInstance3D.new(); var pm:=BoxMesh.new(); pm.size=Vector3(W*.96,.02,1.4); f.mesh=pm; f.position=r.position-Vector3(0,.01,0); add_child(f); rs[-1].append(f)
				r.play(clip,PackedVector2Array(),.001,{"hold":true,"speed":1.0,"to":(k+.5)/n if L>0 else 0.0})
		for i in int(a.get("pre","50")):
			for q in rs: q[0].tick(1.0/30)
			await get_tree().process_frame
		RenderingServer.render_loop_enabled=true
		for i in 3: await get_tree().process_frame
		await RenderingServer.frame_post_draw
		get_viewport().get_texture().get_image().save_png("%s/%s_%s.png"%[out,a.get("char","hero"),clip]); print("SHOT ",clip," ",RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))
		for q in rs: q[0].queue_free(); q[2].queue_free()
	get_tree().quit()
