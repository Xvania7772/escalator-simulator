extends Node3D
## Просмотр деталей: names=a,b,c w=шаг cam=x,y,z t=x,y,z fov
func _ready()->void:
	var a:Dictionary=G.args; var e:=Environment.new(); var s:=Sky.new(); var pm:=ProceduralSkyMaterial.new(); s.sky_material=pm; e.sky=s; e.background_mode=Environment.BG_COLOR; e.background_color=Color(.30,.33,.37); e.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR; e.ambient_light_color=Color(.6,.68,.8); e.ambient_light_energy=.6; e.tonemap_mode=Environment.TONE_MAPPER_AGX; e.tonemap_exposure=1.3
	var w:=WorldEnvironment.new(); w.environment=e; add_child(w)
	for q in [[Vector3(-3,3,4),Color(1,.93,.85),2.4,true],[Vector3(3,2,-3),Color(.6,.78,1),1.2,false]]: var l:=DirectionalLight3D.new(); l.light_color=q[1]; l.light_energy=q[2]; l.shadow_enabled=q[3]; l.directional_shadow_max_distance=60; add_child(l); l.look_at_from_position(q[0],Vector3.ZERO)
	RenderingServer.global_shader_parameter_set("snow",float(a.get("snow","0"))); var N:Array=a.names.split(","); var W:=float(a.get("w","3")); var x:=0.0
	for n in N: var m:=World.piece(n); add_child(m); m.position.x=x; m.rotation_degrees.y=float(a.get("yaw","0")); x+=W; print(n," ",m.get_aabb().size)
	var p:Array=a.get("cam","").split(","); var t:Array=a.get("t","").split(","); var c:=Camera3D.new(); add_child(c); c.current=true; c.fov=float(a.get("fov","40")); var mx:=(x-W)/2; var P:=Vector3(mx,2,W*N.size()*.9+2) if p.size()<3 else Vector3(float(p[0]),float(p[1]),float(p[2])); c.look_at_from_position(P,Vector3(mx,1.3,0) if t.size()<3 else Vector3(float(t[0]),float(t[1]),float(t[2])))
	var f:=MeshInstance3D.new(); var pl:=PlaneMesh.new(); pl.size=Vector2(200,200); f.mesh=pl; var sm:=StandardMaterial3D.new(); sm.albedo_color=Color(.2,.2,.2); f.material_override=sm; add_child(f)
	for i in 5: await get_tree().process_frame
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(a.get("out","/tmp/claude-0/kit.png")); get_tree().quit()
