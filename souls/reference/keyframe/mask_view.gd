extends Node3D
## Маска крупно: анфас, вполоборота и в шляпе.
func _ready()->void:
	var out:=OS.get_cmdline_user_args()[0]
	var e:=Environment.new(); e.background_mode=Environment.BG_COLOR; e.background_color=Color(.035,.038,.045); e.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR; e.ambient_light_color=Color(.55,.62,.78); e.ambient_light_energy=.35; e.tonemap_mode=Environment.TONE_MAPPER_AGX; e.ssao_enabled=true; e.ssao_radius=.05; e.glow_enabled=true; e.glow_intensity=.5
	var w:=WorldEnvironment.new(); w.environment=e; add_child(w)
	for q in [[Vector3(-1.6,2.6,2.6),Color(1,.86,.72),2.0],[Vector3(3,2.2,-1.2),Color(.55,.75,1),2.2]]:
		var l:=DirectionalLight3D.new(); l.light_color=q[1]; l.light_energy=q[2]; l.shadow_enabled=true; l.directional_shadow_max_distance=4; add_child(l); l.look_at_from_position(q[0]+Vector3(0,1.6,0),Vector3(0,1.6,0))
	var gone:=ShaderMaterial.new(); var s:=Shader.new(); s.code="shader_type spatial; void fragment(){ discard; }"; gone.shader=s; var x:=-.27
	for v in [[0.0,true],[-38.0,true],[18.0,false]]:
		var h:Node3D=(load("res://hero.glb") as PackedScene).instantiate(); add_child(h); var d:=Mats.hero()
		if v[1]:
			for n in d:
				if not n in ["mask","ember","dark"]: d[n]=gone
		Mats.dress(h,d); var a:AnimationPlayer=h.find_children("*","AnimationPlayer",true,false)[0]; a.play("T-Pose"); a.seek(0,true); a.pause()
		if not v[1]:
			for n in ["upperarm.l","upperarm.r"]: Pose.turn(h.find_children("*","Skeleton3D",true,false)[0],n,Vector3.BACK,70.0 if n.ends_with("r") else -70.0)
		h.rotation_degrees.y=v[1 if false else 0]; h.position=Vector3(x,0,0 if v[1] else -.35); x+=.27 if v[1] else 0.0
		if x>.0: x=.33
	var c:=Camera3D.new(); add_child(c); c.current=true; c.fov=20; c.position=Vector3(0,1.62,1.45); c.look_at(Vector3(.03,1.655,0))
	for i in 5: await get_tree().process_frame
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(out); print("SHOT"); get_tree().quit()
