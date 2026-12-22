class_name Air extends Node3D
## Небо, свет, туман, погода. Состояние зоны плавно зависит от места игрока на горе.
var e:=Environment.new(); var we:=WorldEnvironment.new(); var moon:=DirectionalLight3D.new(); var fill:=DirectionalLight3D.new(); var rim:=DirectionalLight3D.new(); var key:=DirectionalLight3D.new(); var sky:ShaderMaterial; var mist:FogVolume; var mm:ShaderMaterial; var cur:={}; var over:={}; var overw:=0.0; var parts:={}; var q:=2; var qt:=0.0
# порядок: кладбище, тории, деревня, подъём, вершина
const Z:=[
 {"z":[-60,52],"top":Color(.007,.014,.030),"mid":Color(.020,.040,.070),"hor":Color(.060,.105,.150),"ridge":Color(.012,.022,.036),"glow":Color(.0,.0,.0),"moon":1.0,"cloud":.50,"cc":Color(.025,.040,.062),"cl":Color(.22,.30,.42),"stars":1.0,"L":Color(.56,.74,1.0),"Le":3.2,"rim":2.2,"fe":.9,"ldir":Vector3(.78,.62,.05),"dir":Vector3(.42,.52,-.74),"amb":Color(.22,.34,.48),"ae":1.8,"fd":.0085,"fc":Color(.040,.072,.104),"vd":.010,"va":Color(.66,.78,.88),"mist":.13,"mt":1.7,"exp":1.30,"sat":1.02,"wind":Vector4(1,.3,.40,.2),"snow":0.0,"wet":.15,"rain":0.0,"flake":0.0,"petal":0.0,"motes":1.0,"sea":0.0},
 {"z":[70,196],"top":Color(.008,.018,.045),"mid":Color(.070,.135,.29),"hor":Color(.16,.29,.52),"ridge":Color(.016,.028,.056),"glow":Color(.0,.0,.0),"moon":.62,"cloud":.42,"cc":Color(.035,.055,.10),"cl":Color(.30,.38,.55),"stars":1.0,"L":Color(.60,.76,1.0),"Le":5.0,"rim":1.7,"fe":1.25,"key":1.9,"ldir":Vector3(.70,.56,-.36),"dir":Vector3(.72,.50,-.68),"amb":Color(.24,.34,.56),"ae":2.05,"fd":.0125,"fc":Color(.060,.125,.28),"vd":.0070,"va":Color(.62,.74,.95),"mist":.12,"mt":1.1,"exp":1.32,"sat":1.10,"wind":Vector4(1,.4,.60,.5),"snow":0.0,"wet":.25,"rain":0.0,"flake":0.0,"petal":1.0,"motes":.3,"sea":0.0},
 {"z":[216,326],"top":Color(.016,.028,.034),"mid":Color(.040,.068,.075),"hor":Color(.120,.170,.165),"ridge":Color(.025,.042,.045),"glow":Color(.0,.0,.0),"moon":.0,"cloud":1.0,"cc":Color(.032,.050,.055),"cl":Color(.105,.140,.142),"stars":0.0,"L":Color(.66,.86,.88),"Le":1.75,"rim":2.3,"fe":.85,"key":1.25,"ldir":Vector3(-.45,.80,.25),"dir":Vector3(-.30,.72,-.62),"amb":Color(.26,.39,.41),"ae":1.65,"fd":.0125,"fc":Color(.070,.102,.103),"vd":.016,"va":Color(.70,.84,.84),"mist":.10,"mt":1.2,"exp":1.78,"sat":.94,"wind":Vector4(.8,-.5,.75,.8),"snow":0.0,"wet":1.0,"rain":1.0,"flake":0.0,"petal":0.0,"motes":0.0,"sea":0.0},
 {"z":[350,466],"top":Color(.045,.065,.125),"mid":Color(.150,.165,.255),"hor":Color(.50,.36,.36),"ridge":Color(.075,.085,.135),"glow":Color(.95,.38,.18),"moon":.0,"cloud":.62,"cc":Color(.105,.110,.165),"cl":Color(.80,.46,.40),"stars":.25,"L":Color(1.0,.72,.56),"Le":2.0,"rim":2.2,"fe":.75,"ldir":Vector3(.72,.46,-.42),"dir":Vector3(.42,.26,-.87),"amb":Color(.36,.42,.62),"ae":1.0,"fd":.0072,"fc":Color(.165,.150,.205),"vd":.010,"va":Color(.90,.82,.88),"mist":.05,"mt":1.0,"exp":1.18,"sat":1.05,"wind":Vector4(1,.2,.8,.9),"snow":1.0,"wet":0.0,"rain":0.0,"flake":1.0,"petal":.4,"motes":0.0,"sea":0.0},
 {"z":[486,600],"top":Color(.075,.105,.20),"mid":Color(.30,.26,.34),"hor":Color(.98,.56,.36),"ridge":Color(.14,.13,.19),"glow":Color(1.0,.46,.17),"moon":.0,"cloud":.50,"cc":Color(.19,.155,.215),"cl":Color(1.0,.58,.38),"stars":.0,"L":Color(1.0,.70,.46),"Le":3.0,"rim":2.2,"fe":.75,"ldir":Vector3(.62,.36,-.62),"dir":Vector3(.30,.235,-.92),"amb":Color(.40,.42,.60),"ae":1.0,"fd":.0040,"fc":Color(.28,.20,.21),"vd":.006,"va":Color(1.0,.84,.76),"mist":.03,"mt":.8,"exp":1.10,"sat":1.06,"wind":Vector4(1,.1,1.0,1.1),"snow":1.0,"wet":0.0,"rain":0.0,"flake":1.0,"petal":1.0,"motes":0.0,"sea":1.0}]
static func mixd(a:Dictionary,b:Dictionary,t:float)->Dictionary:
	var o:={}
	for k in a:
		if k=="z" or not b.has(k): o[k]=a[k]
		elif a[k] is Color: o[k]=(a[k] as Color).lerp(b[k],t)
		elif a[k] is Vector3: o[k]=(a[k] as Vector3).lerp(b[k],t)
		elif a[k] is Vector4: o[k]=(a[k] as Vector4).lerp(b[k],t)
		else: o[k]=lerpf(a[k],b[k],t)
	return o
static func at(y:float)->Dictionary:
	for i in Z.size():
		if y<=Z[i].z[1]: 
			if y>=Z[i].z[0] or i==0: return Z[i]
			return mixd(Z[i-1],Z[i],smoothstep(Z[i-1].z[1],Z[i].z[0],y))
	return Z[-1]
func setup(w:World)->Air:
	sky=Mats.sm("sky",{"moon_tex":Mats.tex("moon")}); var s:=Sky.new(); s.sky_material=sky; s.radiance_size=Sky.RADIANCE_SIZE_128; s.process_mode=Sky.PROCESS_MODE_INCREMENTAL
	e.background_mode=Environment.BG_SKY; e.sky=s; e.ambient_light_source=Environment.AMBIENT_SOURCE_SKY; e.ambient_light_sky_contribution=.30; e.reflected_light_source=Environment.REFLECTION_SOURCE_SKY; e.tonemap_mode=Environment.TONE_MAPPER_AGX
	e.glow_enabled=true; e.glow_intensity=.75; e.glow_bloom=.04; e.glow_hdr_threshold=1.05; e.glow_hdr_luminance_cap=5.0; e.glow_blend_mode=Environment.GLOW_BLEND_MODE_SCREEN; e.fog_enabled=true; e.fog_aerial_perspective=.55; e.fog_sky_affect=0.0; e.adjustment_enabled=true; e.adjustment_contrast=1.10
	we.environment=e; add_child(we); moon.shadow_enabled=true; moon.directional_shadow_max_distance=70; moon.directional_shadow_split_1=.10; moon.directional_shadow_split_2=.25; moon.directional_shadow_split_3=.5; moon.shadow_blur=1.3; moon.light_angular_distance=.5; moon.shadow_normal_bias=1.2; moon.directional_shadow_blend_splits=true; add_child(moon); fill.light_volumetric_fog_energy=0; fill.light_specular=.0; add_child(fill)
	for l in [rim,key]: l.light_cull_mask=2; l.light_volumetric_fog_energy=0; l.sky_mode=DirectionalLight3D.SKY_MODE_LIGHT_ONLY; add_child(l) # контур и мягкий свет только для персонажей, от камеры
	if RenderingServer.get_current_rendering_method()=="forward_plus" and w.hmap:
		mist=FogVolume.new(); mist.size=Vector3(90,14,90); mm=Mats.sm("mist",{"hmap":w.hmap,"rect":w.rect}); mist.material=mm; add_child(mist)
	quality(q); weather(); return self
func quality(l:int)->void:
	q=l; var fp:=RenderingServer.get_current_rendering_method()=="forward_plus"; e.ssao_enabled=l>=1 and fp; e.ssao_radius=.8; e.ssao_intensity=2.2; e.ssil_enabled=l>=2 and fp; e.ssil_intensity=.7; e.volumetric_fog_enabled=fp and l>=1; e.volumetric_fog_length=64; e.volumetric_fog_sky_affect=.80; e.volumetric_fog_anisotropy=.55; e.volumetric_fog_ambient_inject=.22; e.volumetric_fog_detail_spread=1.8; e.ssr_enabled=l>=2 and fp; e.ssr_max_steps=48; e.ssr_fade_in=.1; e.ssr_fade_out=1.5
	moon.directional_shadow_mode=[DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS,DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS,DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS][l]; moon.directional_shadow_max_distance=[38,46,52][l]; RenderingServer.directional_shadow_atlas_set_size([2048,4096,4096][l],true)
func apply(y:float,p:Vector3,snap:=false)->void:
	if qt>0 and not snap: qt-=get_process_delta_time(); if qt<=0: e.sky.process_mode=Sky.PROCESS_MODE_INCREMENTAL
	var d:=at(y)
	if overw>0: d=mixd(d,over,overw)
	var n:=d.hash(); 
	if snap: e.sky.process_mode=Sky.PROCESS_MODE_QUALITY; qt=.5 # отражения неба пересчитать сразу, а не по кусочку
	if snap or n!=cur.get("h",0):
		cur=d.duplicate(); cur.h=n
		for k in [["top","top"],["mid","mid"],["hor","hor"],["ridge","ridge"],["glow_col","glow"],["moon","moon"],["cloud","cloud"],["cloud_col","cc"],["cloud_lit","cl"],["stars","stars"],["sea","sea"],["moon_dir","dir"]]: sky.set_shader_parameter(k[0],d[k[1]])
		sky.set_shader_parameter("glow_dir",Vector3(d.dir.x,.03,d.dir.z)); moon.light_color=d.L; moon.light_energy=d.Le; moon.light_volumetric_fog_energy=.30; moon.look_at_from_position(d.ldir,Vector3.ZERO); fill.light_color=d.amb.lightened(.2); fill.light_energy=d.fe; fill.light_color=Color(.80,.74,.74); fill.look_at_from_position(Vector3(-d.ldir.x*.6,.45,.9),Vector3.ZERO)
		e.ambient_light_color=d.amb; e.ambient_light_energy=d.ae; e.fog_density=d.fd; e.fog_light_color=d.fc; e.volumetric_fog_density=d.vd; e.volumetric_fog_albedo=d.va; e.tonemap_exposure=d.exp*bright; e.adjustment_saturation=d.sat
		RenderingServer.global_shader_parameter_set("wind",d.wind); RenderingServer.global_shader_parameter_set("snow",d.snow); RenderingServer.global_shader_parameter_set("wetness",d.wet)
		if mm: mm.set_shader_parameter("amt",d.mist*2.2); mm.set_shader_parameter("tall",d.mt); mm.set_shader_parameter("col",d.va); mm.set_shader_parameter("water",World.me.water if y>215 and y<332 else -99.0)
		for k in parts: var g:GPUParticles3D=parts[k]; var a:float=d[k]; g.emitting=a>.05; g.amount_ratio=clampf(a,.05,1)
	var c:=get_viewport().get_camera_3d()
	if c: 
		var b:=c.global_basis; rim.light_color=cur.L.lerp(Color(.7,.85,1),.3); rim.light_energy=cur.get("rim",2.5); rim.look_at_from_position(-b.z*1.0+b.x*.75+Vector3.UP*.75,Vector3.ZERO); key.light_color=Color(1,.80,.60); key.light_energy=cur.get("key",1.0); key.light_specular=2.2; rim.light_specular=1.2; key.look_at_from_position(b.z*.8-b.x*.9+Vector3.UP*.7,Vector3.ZERO)
	if mist: mist.global_position=Vector3(p.x,p.y+3.5,p.z)
	for k in parts: parts[k].global_position=p+Vector3(0,parts[k].get_meta("up"),0)
var bright:=1.0
func weather()->void:
	var A:=[]; var B:=[]
	for i in 12:
		if i<World.me.j.get("roof",[]).size(): var r:Array=World.me.j.roof[i]; A.append(Vector4(r[0],-r[1],cos(r[2]),sin(r[2]))); B.append(Vector4(r[3],r[4],r[5],0))
		else: A.append(Vector4.ZERO); B.append(Vector4.ZERO)
	var mk:=func(k:String,n:int,box:Vector3,up:float,life:float,mesh:Mesh,o:Dictionary):
		var g:=GPUParticles3D.new(); g.amount=n; g.lifetime=life; g.preprocess=life; g.draw_pass_1=mesh; g.visibility_aabb=AABB(Vector3(-30,-20,-30),Vector3(60,40,60)); g.set_meta("up",up); g.local_coords=false; g.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var m:=ParticleProcessMaterial.new(); m.emission_shape=ParticleProcessMaterial.EMISSION_SHAPE_BOX; m.emission_box_extents=box; m.direction=o.get("dir",Vector3(0,-1,0)); m.spread=o.get("spread",10); m.initial_velocity_min=o.v[0]; m.initial_velocity_max=o.v[1]; m.gravity=o.get("g",Vector3.ZERO); m.scale_min=o.get("s",[1,1])[0]; m.scale_max=o.get("s",[1,1])[1]
		if o.has("turb"): m.turbulence_enabled=true; m.turbulence_noise_strength=o.turb; m.turbulence_noise_scale=3.0; m.turbulence_influence_min=.05; m.turbulence_influence_max=.16
		if o.has("spin"): m.angle_min=-180; m.angle_max=180; m.angular_velocity_min=-o.spin; m.angular_velocity_max=o.spin; m.particle_flag_rotate_y=true
		var sm:=mesh.surface_get_material(0) as ShaderMaterial
		if sm: sm.set_shader_parameter("roofs",A); sm.set_shader_parameter("rdim",B)
		g.process_material=m; g.emitting=false; add_child(g); parts[k]=g
	var dot:=func(sz:Vector2,mat:Material)->Mesh: var qm:=QuadMesh.new(); qm.size=sz; qm.material=mat; return qm
	mk.call("rain",2600,Vector3(13,1,13),9.0,.85,dot.call(Vector2(.012,.62),Mats.sm("rain",{})),{"v":[14,17],"spread":2,"dir":Vector3(.10,-1,-.05)})
	mk.call("flake",1700,Vector3(16,8,16),4.0,6.0,dot.call(Vector2(.034,.034),Mats.sm("flake",{"col":Color(.95,.96,1.0)})),{"v":[.7,1.5],"dir":Vector3(.9,-.8,.25),"spread":22,"turb":1.0,"s":[.5,1.5]})
	mk.call("motes",260,Vector3(12,3,12),1.5,7.0,dot.call(Vector2(.022,.022),Mats.sm("flake",{"col":Color(.55,.95,.55),"e":2.6,"blink":1.0})),{"v":[.05,.25],"spread":180,"turb":1.2,"s":[.5,1.3]})
	mk.call("petal",110,Vector3(14,4,14),4.0,7.0,World.mesh("leaf"),{"v":[.6,1.3],"dir":Vector3(.8,-.7,.2),"spread":28,"turb":1.6,"spin":140,"s":[.9,1.5]})
