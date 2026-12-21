class_name Mats
const CLOTH := """
shader_type spatial;
render_mode cull_disabled, diffuse_burley;
uniform sampler2D alb : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D nrm : hint_normal, repeat_enable, filter_linear_mipmap_anisotropic;
uniform vec3 tint : source_color; uniform float scale=1.0; uniform float nstr=1.0; uniform float wind=0.0; uniform float dirt=0.6; uniform float keep=0.35; uniform float back=0.25;
varying vec3 wp;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void vertex(){ float w=UV2.x*wind; float t=TIME*1.7; vec3 p=VERTEX;
	VERTEX.x+=w*(.05*sin(p.y*7.0+t*2.0+p.x*4.0)+.03*sin(p.y*13.0-t*3.0)); VERTEX.z-=w*.05*sin(p.x*6.0+p.y*5.0+t*2.3); wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
void fragment(){ vec3 a=texture(alb,UV*scale).rgb; float l=dot(a,vec3(.33)); a=mix(vec3(l*2.2),a*2.0,keep)*tint;
	float n=vn(UV*9.0)*.6+vn(UV*31.0)*.4; a*=mix(1.0,.45+.9*n,dirt); a=mix(a,vec3(.055,.045,.035),dirt*smoothstep(.55,.0,wp.y)*(.35+.6*n));
	ALBEDO=a; NORMAL_MAP=texture(nrm,UV*scale).rgb; NORMAL_MAP_DEPTH=nstr; ROUGHNESS=.93; SPECULAR=.25; BACKLIGHT=tint*back; }
"""
static var cache := {}
static func t(p:String)->Texture2D: return load("res://"+p)
static func cloth(tex:String,tint:Color,sc:float,wind:=0.0,dirt:=.6,keep:=.3,back:=.2)->ShaderMaterial:
	if not cache.has("sh"):
		var s:=Shader.new(); s.code=CLOTH; cache["sh"]=s
	var m:=ShaderMaterial.new(); m.shader=cache["sh"]
	m.set_shader_parameter("alb",t("ph/tex/%s_Diffuse.jpg"%tex)); m.set_shader_parameter("nrm",t("ph/tex/%s_nor_gl.jpg"%tex))
	for kv in [["tint",tint],["scale",sc],["wind",wind],["dirt",dirt],["keep",keep],["back",back],["nstr",1.3]]: m.set_shader_parameter(kv[0],kv[1])
	return m
static func pbr(tex:String,tint:Color,sc:float,metal:=0.0,rough:=1.0,tri:=false)->StandardMaterial3D:
	var m:=StandardMaterial3D.new(); m.albedo_texture=t("ph/tex/%s_Diffuse.jpg"%tex); m.albedo_color=tint
	m.normal_enabled=true; m.normal_texture=t("ph/tex/%s_nor_gl.jpg"%tex); m.uv1_scale=Vector3.ONE*sc
	var a:=t("ph/tex/%s_arm.jpg"%tex); m.roughness_texture=a; m.roughness_texture_channel=BaseMaterial3D.TEXTURE_CHANNEL_GREEN; m.roughness=rough
	m.ao_enabled=true; m.ao_texture=a; m.ao_texture_channel=BaseMaterial3D.TEXTURE_CHANNEL_RED; m.metallic=metal
	if tri: m.uv1_triplanar=true; m.uv1_world_triplanar=true
	m.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	return m
static func hero()->Dictionary:
	var d:={}
	d["hakama"]=cloth("rough_linen",Color(.085,.095,.125),2.2,0,.6)
	d["kimono"]=cloth("rough_linen",Color(.150,.150,.165),2.2,0,.6)
	d["collar"]=cloth("rough_linen",Color(.10,.10,.12),2.5)
	d["wrap"]=cloth("hessian_230",Color(.26,.22,.17),2.0,0,.7)
	d["glove"]=cloth("rough_linen",Color(.07,.065,.065),3.0)
	d["cord"]=cloth("rough_linen",Color(.36,.035,.03),3.0,0,.45)
	d["scarf"]=cloth("rough_linen",Color(.40,.020,.016),1.8,1.0,.45,.2,.5)
	d["cloak"]=cloth("hessian_230",Color(.115,.105,.10),1.6,1.0,.75,.3,.15)
	d["straw"]=cloth("reed_roof_04",Color(.40,.315,.205),1.0,0,.65,.5,.35)
	d["strawdark"]=cloth("reed_roof_04",Color(.22,.16,.10),1.0,0,.5)
	d["bamboo"]=cloth("reed_roof_04",Color(.40,.30,.17),1.0,0,.4)
	var l:=pbr("rusty_metal_02",Color(.075,.068,.07),1.3,.05,.85); l.clearcoat_enabled=true; l.clearcoat=.12; l.clearcoat_roughness=.45; d["lacquer"]=l
	d["edge"]=pbr("rusty_metal_02",Color(.30,.25,.19),2.5,.85,.62)
	d["mino"]=cloth("reed_roof_04",Color(.26,.205,.135),1.0,1.0,.7,.45,.25)
	d["rope"]=cloth("reed_roof_04",Color(.30,.23,.15),1.0,0,.5)
	var em:=StandardMaterial3D.new(); em.albedo_color=Color(.1,.02,0); em.emission_enabled=true; em.emission=Color(1,.36,.08); em.emission_energy_multiplier=4; d["ember"]=em
	d["steel"]=pbr("rusty_metal_02",Color(.42,.42,.44),1.5,.9,.6)
	d["gold"]=pbr("rusty_metal_02",Color(.50,.34,.15),1.5,.9,.75)
	var s:=StandardMaterial3D.new(); s.albedo_color=Color(.012,.010,.012); s.roughness=.22; s.clearcoat_enabled=true; d["saya"]=s
	var k:=StandardMaterial3D.new(); k.albedo_color=Color(.004,.004,.005); k.roughness=1; k.metallic_specular=0; d["dark"]=k
	var h:=StandardMaterial3D.new(); h.albedo_color=Color(.016,.013,.013); h.roughness=.62; h.metallic_specular=.3; h.cull_mode=BaseMaterial3D.CULL_DISABLED; d["hair"]=h
	var m:=StandardMaterial3D.new(); m.albedo_texture=t("mask_albedo.png"); m.normal_enabled=true; m.normal_texture=t("mask_normal.png"); m.normal_scale=1.2; m.roughness=.42; m.emission_enabled=true; m.emission_texture=t("mask_emit.png"); m.emission_operator=BaseMaterial3D.EMISSION_OP_MULTIPLY; m.emission=Color(1,1,1); m.emission_energy_multiplier=2.6; m.subsurf_scatter_enabled=true; m.subsurf_scatter_strength=.15; m.cull_mode=BaseMaterial3D.CULL_DISABLED; d["mask"]=m
	var w:=StandardMaterial3D.new(); var f:=Array(DirAccess.get_files_at("res://")).filter(func(x):return x.begins_with("antique_katana") and x.ends_with(".jpg"))
	for x in f:
		if "diff" in x: w.albedo_texture=t(x)
		elif "nor" in x: w.normal_enabled=true; w.normal_texture=t(x)
		elif "arm" in x: w.roughness_texture=t(x); w.roughness_texture_channel=BaseMaterial3D.TEXTURE_CHANNEL_GREEN; w.metallic_texture=t(x); w.metallic_texture_channel=BaseMaterial3D.TEXTURE_CHANNEL_BLUE; w.metallic=1; w.roughness=.62; w.albedo_color=Color(1.5,1.55,1.65)
	d["katana"]=w
	return d
static func dress(n:Node,d:Dictionary)->void:
	for mi in n.find_children("*","MeshInstance3D",true,false):
		for i in mi.mesh.get_surface_count():
			var nm:String=mi.mesh.surface_get_material(i).resource_name if mi.mesh.surface_get_material(i) else ""
			if d.has(nm): mi.set_surface_override_material(i,d[nm])
			else: print("NO MATERIAL ",nm)
