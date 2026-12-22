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
