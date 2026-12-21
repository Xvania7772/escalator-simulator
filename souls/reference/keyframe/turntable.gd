extends Node3D
func _ready()->void:
	var args:=OS.get_cmdline_user_args(); var out:=args[0]; var clip:=args[1]; var ph:=float(args[2])
	var e:=Environment.new(); e.background_mode=Environment.BG_COLOR; e.background_color=Color(.13,.14,.16); e.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR; e.ambient_light_color=Color(.6,.65,.75); e.ambient_light_energy=.6; e.ssao_enabled=true; e.tonemap_mode=Environment.TONE_MAPPER_ACES
	var w:=WorldEnvironment.new(); w.environment=e; add_child(w)
	var l:=DirectionalLight3D.new(); l.rotation_degrees=Vector3(-40,-35,0); l.light_energy=2.4; l.shadow_enabled=true; add_child(l)
	var l2:=DirectionalLight3D.new(); l2.rotation_degrees=Vector3(-20,150,0); l2.light_energy=1.2; l2.light_color=Color(.6,.75,1); add_child(l2)
	var f:=MeshInstance3D.new(); var pm:=PlaneMesh.new(); pm.size=Vector2(20,20); f.mesh=pm; add_child(f)
	var d:=Mats.hero(); var sc:PackedScene=load("res://hero.glb")
	var views:=[[-2.4,0.0,1],[-.8,90.0,1],[.8,180.0,1],[2.4,-35.0,1]]
	for v in views:
		var s:=sc.instantiate(); add_child(s); s.position=Vector3(v[0],0,0); s.rotation_degrees.y=v[1]; Mats.dress(s,d)
		var a:AnimationPlayer=s.find_children("*","AnimationPlayer",true,false)[0]; a.play(clip); a.seek(a.get_animation(clip).length*ph,true); a.pause()
	var c:=Camera3D.new(); add_child(c); c.current=true; c.fov=30; c.position=Vector3(0,1.15,6.3); c.look_at(Vector3(0,1.0,0))
	if args.size()>3 and args[3]=="close": c.position=Vector3(2.4,1.60,1.9); c.fov=30; c.look_at(Vector3(2.4,1.5,0))
	for i in 10: await get_tree().process_frame
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(out); get_tree().quit()
