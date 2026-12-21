extends Node3D
var rng:=RandomNumberGenerator.new(); var gv:PackedVector3Array; var gn:PackedVector3Array
const SL:=.13/.46
func path_y(z:float)->float: return 0.0 if z>-1.3 else ceilf((-z-1.3)/.46)*.13
func spawn(src:Node,n:String,p:Vector3,ry:=0.0,s:=1.0,M:={})->Node3D:
	var m:=src.find_child(n,true,false).duplicate() as Node3D; add_child(m); m.position=p; m.rotation=Vector3(0,ry,0); m.scale=Vector3.ONE*s; return m
func scatter(mesh:Mesh,mat:Material,n:int,f:Callable,color:=false,shadow:=true)->void:
	var xs:=[]; var tries:=0
	while xs.size()<n and tries<n*30:
		tries+=1; var t=f.call()
		if t!=null: xs.append(t)
	var mm:=MultiMesh.new(); mm.transform_format=MultiMesh.TRANSFORM_3D; mm.use_custom_data=color; mm.mesh=mesh; mm.instance_count=xs.size()
	for i in xs.size():
		mm.set_instance_transform(i,xs[i])
		if color:
			var h:=rng.randf(); var c:=Color(.30,.014,.006).lerp(Color(.50,.12,.012),h*h) if h<.8 else Color(.16,.05,.02); c*=rng.randf_range(.55,1.15); c.a=rng.randf(); mm.set_instance_custom_data(i,c)
	var mi:=MultiMeshInstance3D.new(); mi.multimesh=mm; mi.material_override=mat; mi.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(mi)
func gpoint(minx:float,maxx:float,z0:float,z1:float)->int:
	for k in 60:
		var i:=rng.randi_range(0,gv.size()-1); var v:=gv[i]
		if absf(v.x)>minx and absf(v.x)<maxx and v.z<z0 and v.z>z1: return i
	return -1
func gt(minx:float,maxx:float,z0:float,z1:float,s0:float,s1:float,sink:=.0,al:=.5):
	var i:=gpoint(minx,maxx,z0,z1)
	if i<0: return null
	var up:=Vector3.UP.lerp(gn[i],al).normalized(); var b:=Basis(Quaternion(Vector3.UP,up))*Basis(Vector3.UP,rng.randf()*TAU)
	return Transform3D(b.scaled(Vector3.ONE*rng.randf_range(s0,s1)),gv[i]+Vector3(rng.randf_range(-.1,.1),-sink,rng.randf_range(-.1,.1)))
func _ready()->void:
	rng.seed=11; var o:={}
	for a in OS.get_cmdline_user_args(): var kv:=a.split("=",true,1); o[kv[0]]=kv[1] if kv.size()>1 else "1"
	var shot:String=o.get("shot","hero"); var env:Node3D=(load("res://env.glb") as PackedScene).instantiate(); var M:=World.mats(); Mats.dress(env,M)
	# --- свет и воздух
	var e:=Environment.new(); var sky:=Sky.new(); var pm:=PanoramaSkyMaterial.new(); pm.panorama=load("res://ph/hdri/qwantani_moonrise_puresky.hdr"); pm.energy_multiplier=.5; sky.sky_material=pm; sky.radiance_size=Sky.RADIANCE_SIZE_128
	e.sky=sky; e.background_mode=Environment.BG_COLOR; e.background_color=Color(.026,.047,.088); e.ambient_light_source=Environment.AMBIENT_SOURCE_SKY; e.ambient_light_sky_contribution=.35; e.ambient_light_color=Color(.16,.25,.42); e.ambient_light_energy=.75; e.reflected_light_source=Environment.REFLECTION_SOURCE_SKY
	e.tonemap_mode=Environment.TONE_MAPPER_AGX; e.tonemap_exposure=1.25; e.ssao_enabled=true; e.ssao_radius=.7; e.ssao_intensity=2.6; e.ssil_enabled=true; e.ssil_intensity=.8
	e.glow_enabled=true; e.glow_intensity=.55; e.glow_bloom=.06; e.glow_hdr_threshold=1.0; e.glow_blend_mode=Environment.GLOW_BLEND_MODE_SCREEN
	e.volumetric_fog_enabled=true; e.volumetric_fog_density=.015; e.volumetric_fog_albedo=Color(.62,.74,.95); e.volumetric_fog_anisotropy=.62; e.volumetric_fog_length=60; e.volumetric_fog_ambient_inject=.10; e.volumetric_fog_detail_spread=1.6; e.volumetric_fog_temporal_reprojection_enabled=true
	e.fog_enabled=true; e.fog_density=.014; e.fog_light_color=Color(.030,.056,.105); e.fog_aerial_perspective=0; e.fog_sky_affect=0
	e.adjustment_enabled=true; e.adjustment_contrast=1.10; e.adjustment_saturation=1.08
	var w:=WorldEnvironment.new(); w.environment=e; add_child(w)
	var moon:=DirectionalLight3D.new(); moon.light_color=Color(.62,.78,1.0); moon.light_energy=2.9; moon.shadow_enabled=true; moon.directional_shadow_max_distance=45; moon.shadow_blur=1.2; moon.light_volumetric_fog_energy=.42; moon.light_angular_distance=.6; add_child(moon); moon.look_at_from_position(Vector3(17,17,-30),Vector3(0,0,0))
	var disc:=MeshInstance3D.new(); var sm:=SphereMesh.new(); sm.radius=7.6; sm.height=15.2; sm.radial_segments=96; sm.rings=48; disc.mesh=sm; var dm:=StandardMaterial3D.new(); dm.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED; dm.disable_fog=true; dm.albedo_color=Color(1.25,1.32,1.45); dm.albedo_texture=load("res://moon.png"); disc.material_override=dm; disc.position=Vector3(55,45,-108); disc.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(disc)
	for q in [[Vector3(0,.2,-9),Vector3(44,3.4,30),.10],[Vector3(0,12.5,-44),Vector3(30,14,12),.10]]:
		var fv:=FogVolume.new(); fv.size=q[1]; fv.position=q[0]; var fm:=ShaderMaterial.new(); var fs:=Shader.new(); fs.code="shader_type fog; uniform float d; float h(vec3 p){return fract(sin(dot(p,vec3(12.98,78.23,37.7)))*43758.5);} float n(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);} void fog(){ float v=n(WORLD_POSITION*vec3(.35,.8,.35)+vec3(TIME*.05,0,0))*.65+n(WORLD_POSITION*1.1)*.35; DENSITY=d*smoothstep(.38,.75,v)*smoothstep(1.0,.45,UVW.y)*smoothstep(.0,.2,UVW.x)*smoothstep(1.0,.8,UVW.x)*smoothstep(1.0,.72,UVW.z); ALBEDO=vec3(.6,.74,.95); }"; fm.shader=fs; fm.set_shader_parameter("d",q[2]); fv.material=fm; add_child(fv)
	var gate:=OmniLight3D.new(); gate.position=Vector3(0,14.5,-50); gate.light_color=Color(.55,.75,1); gate.light_energy=10; gate.omni_range=26; gate.light_volumetric_fog_energy=5; add_child(gate)
	var fill:=DirectionalLight3D.new(); fill.light_color=Color(.45,.6,.95); fill.light_energy=.34; fill.light_volumetric_fog_energy=0; add_child(fill); fill.look_at_from_position(Vector3(-4,5,9),Vector3.ZERO)
	# --- мир
	for n in ["ground","stairs","landing"]: spawn(env,n,Vector3.ZERO)
	var gm:Array=(env.find_child("ground",true,false) as MeshInstance3D).mesh.surface_get_arrays(0); gv=gm[Mesh.ARRAY_VERTEX]; gn=gm[Mesh.ARRAY_NORMAL]
	for i in 15:
		var z:=-2.15-i*2.52; var T:=spawn(env,"torii",Vector3(rng.randf_range(-.03,.03),path_y(z)-.12,z),rng.randf_range(-.025,.025)); T.rotation.z=rng.randf_range(-.012,.012); T.scale=Vector3.ONE*rng.randf_range(.97,1.03)
		if i==0: spawn(env,"shimenawa",T.position,T.rotation.y)
	spawn(env,"belltower",Vector3(0,path_y(-38.2)+1.3,-42.0),0,1.35)
	var li:=0
	for q in [[-2.55,-.55],[2.62,-.85],[-2.75,-6.0],[2.75,-8.6],[-2.75,-13.5],[2.75,-18.5]]:
		var y:=path_y(q[1])+.06; spawn(env,"lantern",Vector3(q[0],y,q[1]),.3*li,1.0).rotation.z=rng.randf_range(-.04,.04)
		var ol:=OmniLight3D.new(); ol.position=Vector3(q[0],y+1.36,q[1]); ol.light_color=Color(1,.46,.15); ol.light_energy=2.2 if li<2 else 2.4; ol.omni_range=6.5; ol.omni_attenuation=1.5; ol.light_volumetric_fog_energy=1.1; ol.light_size=.12; ol.shadow_enabled=false; add_child(ol)
		li+=1
	for q in [[-5.2,-3.2,0],[6.5,-4.4,1],[-4.4,-9.5,2],[9.0,-8.8,0],[4.5,-13.0,2],[-7.4,-7.0,1],[-5.4,-15.5,0],[6.4,-18.0,1],[-9.5,-12.5,2],[14.0,-14.0,0],[-4.9,-22.0,1],[5.0,-24.0,0],[-8.0,-21.0,2],[8.6,-25.0,2],[-11,-4.0,0],[11,-6.5,1],[-6,-30,0],[6.4,-32,1],[-13,-17,1],[13.5,-20,0],[-4.6,-36,2],[4.9,-38,0]]:
		spawn(env,"trunk%d"%q[2],Vector3(q[0],path_y(q[1])+1.1,q[1]),rng.randf()*TAU,rng.randf_range(.85,1.15))
	# --- растительность Poly Haven
	for d in [["fern_02",210,1.75,6.5,3.2,-17.0,.75,1.5],["rock_moss_set_02",26,2.6,8.0,3.0,-20.0,.35,.8],["rock_moss_set_01",12,4.2,11.0,1.0,-24.0,.5,.9],["weed_plant_02",150,1.62,3.4,4.0,-9.0,1.0,2.0]]:
		var sc:Node=(load("res://ph/models/%s/%s.gltf"%[d[0],d[0]]) as PackedScene).instantiate(); var ms:=sc.find_children("*","MeshInstance3D",true,false)
		for m in ms:
			var rock:bool=d[0].begins_with("rock"); scatter(m.mesh,null,int(d[1]/float(ms.size())),func(): return gt(d[2],d[3],d[4],d[5],d[6],d[7],.12 if rock else .02,.4))
	var leaf:Mesh=(env.find_child("leaf",true,false) as MeshInstance3D).mesh; var lm:=World.sh(World.LEAF,{}); var ls:=World.sh(World.LEAF,{"sway":1.0})
	scatter(leaf,lm,5200,func():
		var z:=3.5-pow(rng.randf(),1.5)*17.0; var x:=rng.randfn(0,1.0)*1.5
		if rng.randf()<.55: x=signf(x)*(1.62-absf(rng.randfn(0,.28)))
		if absf(x)>1.65: return null
		var b:=Basis.from_euler(Vector3(rng.randfn(0,.22),rng.randf()*TAU,rng.randfn(0,.22))); return Transform3D(b.scaled(Vector3.ONE*rng.randf_range(.75,1.25)),Vector3(x,path_y(z)+.022+rng.randf()*.012,z)),true,false)
	scatter(leaf,lm,6500,func():
		var t=gt(1.6,6.0,4.0,-14.0,.8,1.3,-.03,1.0); 
		if t!=null: t.basis=t.basis*Basis.from_euler(Vector3(rng.randfn(0,.3),0,rng.randfn(0,.3)))
		return t,true,false)
	for q in [[-5.0,3.75,.5,.10,0,1.0],[-5.9,4.5,-1.2,-.30,1,1.15],[-3.9,3.0,1.9,.25,1,.62],[5.6,4.6,-.9,PI-.30,2,1.0],[7.4,5.2,-3.4,PI+.15,0,1.25],[-8.2,6.0,-5.5,.1,2,1.4]]:
		var T:=Transform3D(Basis(Vector3.UP,q[3]).scaled(Vector3.ONE*q[5]),Vector3(q[0],q[1],q[2])); var br:=spawn(env,"maple%d"%q[4],Vector3.ZERO); br.transform=T
		var pv:PackedVector3Array=(env.find_child("leafpts%d"%q[4],true,false) as MeshInstance3D).mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]; var ix:=[0]
		scatter(leaf,ls,mini(3000,pv.size()),func():
			var p:=T*pv[rng.randi_range(0,pv.size()-1)]; return Transform3D(Basis.from_euler(Vector3(rng.randfn(0,.6),rng.randf()*TAU,rng.randfn(0,.6))).scaled(Vector3.ONE*rng.randf_range(.7,1.25)),p+Vector3(rng.randfn(0,.05),rng.randfn(0,.05),rng.randfn(0,.05))),true,true)
	scatter(leaf,ls,75,func(): return Transform3D(Basis.from_euler(Vector3(rng.randf()*TAU,rng.randf()*TAU,rng.randf()*TAU)).scaled(Vector3.ONE*rng.randf_range(.6,1.1)),Vector3(rng.randf_range(-3,3),rng.randf_range(.3,4.0),rng.randf_range(2.6,-8))),true,false)
	print("scatter ",Time.get_ticks_msec())
	# --- герой
	var h:Node3D=(load("res://hero.glb") as PackedScene).instantiate(); add_child(h); Mats.dress(h,Mats.hero()); h.position=Vector3(-.12,.012,.35)
	var clip:String=o.get("clip","Idle"); var an:AnimationPlayer=h.find_children("*","AnimationPlayer",true,false)[0]; an.play(clip); an.seek(an.get_animation(clip).length*float(o.get("ph",".3")),true); an.pause()
	var cam:=Camera3D.new(); add_child(cam); cam.current=true; var at:=CameraAttributesPractical.new(); cam.attributes=at
	match shot:
		"hero": h.rotation_degrees.y=float(o.get("yaw","30")); cam.fov=46; cam.position=Vector3(.78,.62,3.72); cam.look_at(Vector3(.46,1.36,0)); at.dof_blur_far_enabled=true; at.dof_blur_far_distance=12; at.dof_blur_far_transition=14; at.dof_blur_amount=.022
		"game": h.rotation_degrees.y=180+float(o.get("yaw","14")); cam.fov=52; cam.position=Vector3(.80,1.85,4.1); cam.look_at(Vector3(.25,1.75,-1.5))
		"face": h.rotation_degrees.y=float(o.get("yaw","18")); cam.fov=27; cam.position=Vector3(.75,1.50,2.75); cam.look_at(Vector3(.06,1.50,.35)); at.dof_blur_far_enabled=true; at.dof_blur_far_distance=3.4; at.dof_blur_far_transition=3; at.dof_blur_amount=.10
	Pose.stance(h)
	var rim:=SpotLight3D.new(); rim.light_color=Color(.62,.80,1); rim.light_energy=16; rim.spot_range=9; rim.spot_angle=26; rim.light_volumetric_fog_energy=0; rim.shadow_enabled=true; add_child(rim); rim.look_at_from_position(Vector3(2.4,4.0,-3.4),h.position+Vector3(0,1.2,0))
	var key:=SpotLight3D.new(); key.light_color=Color(1,.62,.32); key.light_energy=float(o.get("key","4.0")); key.spot_range=7; key.spot_angle=24; key.light_volumetric_fog_energy=0; key.shadow_enabled=true; add_child(key); key.look_at_from_position(Vector3(-3.1,1.35,1.7),h.position+Vector3(0,1.25,0))
	for i in int(o.get("frames","26")):
		await get_tree().process_frame
		if i<4 or i%8==0: print("f",i," ",Time.get_ticks_msec())
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(o["out"]); print("SHOT ",RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME)," tris ",RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)," calls"); get_tree().quit()
