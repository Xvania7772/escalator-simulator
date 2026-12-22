extends Node3D
## Снимки мира: at="x,y,h;tx,ty,th;fov|..." (h над землёй) names=a,b out=папка hero=x,y,yaw,clip,ph
func _ready()->void:
	var a:Dictionary=G.args; var t0:=Time.get_ticks_msec(); var w:=World.new(); add_child(w); w.build(); print("мир ",Time.get_ticks_msec()-t0," мс"); var air:=Air.new(); add_child(air); air.setup(w); if a.has("q"): air.quality(int(a.q))
	for k in ["ssr_enabled","ssil_enabled","ssao_enabled","volumetric_fog_enabled","glow_enabled"]:
		if a.has("no_"+k): air.e.set(k,false)
	if a.has("noshadow"): air.moon.shadow_enabled=false
	var c:=Camera3D.new(); add_child(c); c.current=true; c.far=900; c.near=.08; var names:Array=a.get("names","shot").split(","); var k:=0; var r:Rig
	if a.has("hero"):
		var h:Array=a.hero.split(","); r=Rig.new(); add_child(r); r.setup(a.get("char","hero")); if a.get("char","")=="orin": r.biwa()
		else: Cast.arm_rig(r,"hero",a.get("weapon","katana"))
		var x:=float(h[0]); var y:=float(h[1]); r.position=Vector3(x,w.h(x,-y)+.03,-y); r.rotation_degrees.y=float(h[2]); r.reset_springs(); r.play(h[3],PackedVector2Array(),.001,{"hold":true,"to":float(h[4])}); RenderingServer.global_shader_parameter_set("hero_pos",r.position)
		if a.has("relax"): Cast.relaxed(r)
	if a.has("hq"): var vp:=get_viewport(); vp.msaa_3d=Viewport.MSAA_4X; vp.anisotropic_filtering_level=Viewport.ANISOTROPY_8X # как в сборке
	for o in w.j.obj: if o.t=="bell": var bl:=World.piece("bell"); add_child(bl); bl.scale=Vector3.ONE*2.0; bl.position=Vector3(o.x,o.z,-o.y)
	var more:=[]
	for q in (String(a.cast).split("|") if a.has("cast") else PackedStringArray()): # модель,x,y,поворот,клип,фаза,рост,оружие,левое,двумя,параметр
		var h:Array=q.split(","); var m:=Rig.new(); add_child(m); m.setup(h[0]); var x:=float(h[1]); var y:=float(h[2]); m.scale=Vector3.ONE*(float(h[6]) if h.size()>6 else 1.0)
		if h.size()>7 and h[7]!="": m.attach(Cast.weapon(h[7]))
		if h.size()>8 and h[8]!="": m.attach(Cast.weapon(h[8]),true)
		m.two=h.size()>9 and h[9]=="1"; m.position=Vector3(x,w.h(x,-y)+.03,-y); m.rotation_degrees.y=float(h[3]); m.reset_springs(); m.play(h[4],PackedVector2Array(),.001,{"hold":true,"to":float(h[5])})
		if h.size()>9 and h[9]=="r": Cast.relaxed(m)
		more.append(m)
	if a.has("dof"): var at:=CameraAttributesPractical.new(); at.dof_blur_far_enabled=true; at.dof_blur_far_distance=float(a.dof); at.dof_blur_far_transition=4.0; at.dof_blur_amount=.10; c.attributes=at
	for v in a.at.split("|"):
		var s:Array=v.split(";"); var p:Array=s[0].split(","); var q:Array=s[1].split(","); c.fov=float(s[2]) if s.size()>2 else 50.0; var P:=Vector3(float(p[0]),0,-float(p[1])); P.y=w.h(P.x,P.z)+float(p[2]); var Q:=Vector3(float(q[0]),0,-float(q[1])); Q.y=w.h(Q.x,Q.z)+float(q[2]); c.look_at_from_position(P,Q)
		air.apply(-P.z if not a.has("y") else float(a.y),P,true); w.lt=0
		if a.has("env"): for kv in String(a.env).split(","): var z:=kv.split(":"); air.e.set(z[0],float(z[1])) # подмена настроек воздуха для сравнения
		var tf:=Time.get_ticks_msec(); await get_tree().create_timer(.05).timeout
		for i in int(a.get("frames","10")):
			if r: r.tick(1.0/30)
			for m in more: m.tick(1.0/30)
			await get_tree().process_frame; print("f",i," ",Time.get_ticks_msec()-tf)
		await RenderingServer.frame_post_draw
		get_viewport().get_texture().get_image().save_png("%s/%s.png"%[a.get("out","/tmp/claude-0"),names[k]]); print("кадр ",(Time.get_ticks_msec()-tf)/int(a.get("frames","10"))," мс"); print("SHOT ",names[k]," ",RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME)," тр ",RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)," выз ",Time.get_ticks_msec()-t0); k+=1
	get_tree().quit()
