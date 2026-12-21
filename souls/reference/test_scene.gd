extends Node3D
const POSES := [["Idle",0.3],["Running_A",0.2],["2H_Melee_Attack_Slice",0.45],["1H_Melee_Attack_Chop",0.4],["Dodge_Forward",0.2],["Block",0.6],["Death_A",0.95]]
func m(c:Color,e:=0.0)->StandardMaterial3D:
	var x:=StandardMaterial3D.new(); x.albedo_color=c; x.roughness=.7
	if e>0.0: x.emission_enabled=true; x.emission=c; x.emission_energy_multiplier=e
	return x
func b(p:Vector3,s:Vector3,mt:Material,rz:=0.0)->void:
	var i:=MeshInstance3D.new(); var q:=BoxMesh.new(); q.size=s; q.material=mt; i.mesh=q; i.position=p; i.rotation.z=rz; add_child(i)
func torii(z:float)->void:
	var r:=m(Color(.45,.06,.03)); var k:=m(Color(.04,.04,.04))
	for x in [-3.2,3.2]: b(Vector3(x,2.5,z),Vector3(.35,5,.35),r); b(Vector3(x,.2,z),Vector3(.5,.4,.5),k)
	b(Vector3(0,4.2,z),Vector3(7.2,.28,.25),r); b(Vector3(0,5.05,z),Vector3(8,.3,.4),r); b(Vector3(0,5.28,z),Vector3(8.4,.16,.55),k)
func _ready()->void:
	print("RENDERER ",RenderingServer.get_current_rendering_method()," | ",RenderingServer.get_video_adapter_name())
	var e:=Environment.new(); e.background_mode=Environment.BG_COLOR; e.background_color=Color(.1,.13,.2); e.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR; e.ambient_light_color=Color(.4,.5,.75); e.ambient_light_energy=.7
	e.tonemap_mode=Environment.TONE_MAPPER_ACES; e.glow_enabled=true; e.ssao_enabled=true; e.fog_enabled=true; e.fog_light_color=Color(.14,.18,.28); e.fog_density=.025; e.volumetric_fog_enabled=true; e.volumetric_fog_density=.02
	var w:=WorldEnvironment.new(); w.environment=e; add_child(w)
	var l:=DirectionalLight3D.new(); l.rotation_degrees=Vector3(-35,35,0); l.light_color=Color(.75,.85,1); l.light_energy=1.8; l.shadow_enabled=true; add_child(l)
	var g:=StandardMaterial3D.new(); g.albedo_texture=load("res://tex/japanese_stone_wall_Diffuse.jpg"); g.normal_enabled=true; g.normal_texture=load("res://tex/japanese_stone_wall_nor_gl.jpg"); g.uv1_scale=Vector3(12,12,12)
	var f:=MeshInstance3D.new(); var pm:=PlaneMesh.new(); pm.size=Vector2(60,60); pm.material=g; f.mesh=pm; add_child(f)
	for i in 5: torii(-3.0-i*3.5)
	for x in [-2.6,2.6]:
		b(Vector3(x,1.2,-1),Vector3(.3,.4,.3),m(Color(1,.5,.15),4)); b(Vector3(x,.5,-1),Vector3(.15,1,.15),m(Color(.2,.2,.2)))
		var o:=OmniLight3D.new(); o.position=Vector3(x,1.3,-.6); o.light_color=Color(1,.55,.2); o.light_energy=3; o.omni_range=6; add_child(o)
	var sc:PackedScene=load("res://samurai.glb"); var n:=0
	for p in POSES:
		var s:=sc.instantiate(); s.position=Vector3((n-3)*1.45,0,1.0); add_child(s)
		var a:AnimationPlayer=s.find_children("*","AnimationPlayer",true,false)[0]
		if not a.has_animation(p[0]): print("MISSING ",p[0]," ",a.get_animation_list()); continue
		a.play(p[0]); a.seek(a.get_animation(p[0]).length*p[1],true); a.pause(); n+=1
		var sk:Skeleton3D=s.find_children("*","Skeleton3D",true,false)[0]; var lo:=9.0
		for q in 21:
			a.seek(a.get_animation(p[0]).length*q/20.0,true); sk.force_update_all_bone_transforms()
			for bn in ["toes.l","toes.r","toes_l","toes_r"]:
				var bi:=sk.find_bone(bn)
				if bi>=0: lo=minf(lo,(sk.global_transform*sk.get_bone_global_pose(bi)).origin.y)
		a.seek(a.get_animation(p[0]).length*p[1],true); print("ANIM ",p[0]," lowest toe y=",snappedf(lo,.001))
	var c:=Camera3D.new(); c.position=Vector3(0,2.0,8.6); c.fov=50; add_child(c); c.look_at(Vector3(0,1.4,0)); c.current=true
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shot="):
			for i in 12: await get_tree().process_frame
			await RenderingServer.frame_post_draw
			get_viewport().get_texture().get_image().save_png(a.trim_prefix("--shot=")); print("SHOT OK"); get_tree().quit()
