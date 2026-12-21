class_name Mats
## Все материалы игры. Имя материала из GLB -> готовый материал.
static var cache:={}
static func tex(n:String)->Texture2D:
	for e in [".jpg",".png"]:
		if ResourceLoader.exists("res://tex/"+n+e): return load("res://tex/"+n+e)
	return null
static func shader(s:String)->Shader: return load("res://shaders/%s.gdshader"%s)
static func sm(s:String,p:Dictionary)->ShaderMaterial:
	var m:=ShaderMaterial.new(); m.shader=shader(s)
	for k in p: m.set_shader_parameter(k,p[k])
	return m
static func ch(t:String,tint:Color,p:={})->ShaderMaterial:
	var d:={"alb":tex(t+"_diff"),"nrm":tex(t+"_nor"),"arm":tex(t+"_arm"),"tint":tint}; d.merge(p,true); return sm("char",d)
# ткань, металл, солома: [текстура, цвет, параметры]
const CH:={
	"hakama":["rough_linen",Color(.115,.125,.165),{"scale":2.0,"dirt":.75,"nstr":1.4,"sheen":.10}],
	"kimono":["rough_linen",Color(.19,.19,.215),{"scale":2.0,"dirt":.6,"nstr":1.4}],
	"collar":["rough_linen",Color(.30,.28,.25),{"scale":2.2,"dirt":.7}],
	"sleeve_in":["rough_linen",Color(.13,.12,.125),{"scale":3.0,"dirt":.5}],
	"wrap":["hessian_230",Color(.40,.34,.27),{"scale":2.4,"dirt":.8}],
	"glove":["brown_leather",Color(.19,.155,.135),{"scale":2.0,"dirt":.5,"rough":.8,"nstr":.9}],
	"cord":["rough_linen",Color(.34,.034,.028),{"scale":3.0,"dirt":.45,"vary":.35,"back":.1}],
	"scarf":["rough_linen",Color(.56,.030,.022),{"scale":1.7,"dirt":.35,"keep":.2,"back":.45,"nstr":1.2}],
	"cloak":["hessian_230",Color(.185,.170,.165),{"scale":1.5,"dirt":.85,"back":.10,"nstr":1.5}],
	"straw":["reed_roof_04",Color(.36,.27,.165),{"scale":1.0,"dirt":.8,"keep":.5,"back":.25,"vary":.45,"nstr":1.6}],
	"strawdark":["reed_roof_04",Color(.27,.20,.13),{"dirt":.5}],
	"bamboo":["reed_roof_04",Color(.46,.36,.21),{"dirt":.4}],
	"mino":["reed_roof_04",Color(.44,.345,.225),{"dirt":.55,"keep":.45,"back":.22,"vary":.6}],
	"rope":["reed_roof_04",Color(.44,.34,.23),{"dirt":.5}],
	"lacquer":["rusty_metal_02",Color(.105,.10,.108),{"scale":1.4,"metal":.55,"rough":.72,"edge":Color(.52,.50,.47),"edge_amt":.9,"scratch":.7,"dirt":.45,"vary":.30,"nstr":.55,"keep":.25,"gain":1.6}],
	"edge":["rusty_metal_02",Color(.40,.33,.24),{"scale":2.5,"metal":.9,"rough":.62,"dirt":.5,"edge":Color(.75,.65,.48),"edge_amt":.4}],
	"steel":["rusty_metal_02",Color(.42,.42,.44),{"scale":1.5,"metal":.95,"rough":.60,"dirt":.6,"edge":Color(.75,.75,.76),"edge_amt":.8,"scratch":.6}],
	"gold":["rusty_metal_02",Color(.60,.42,.19),{"scale":1.5,"metal":.95,"rough":.62,"dirt":.6,"edge":Color(.95,.74,.38),"edge_amt":.8}],
	"tsuka":["rough_linen",Color(.10,.10,.12),{"scale":4.0,"dirt":.4}],
	"tsuka_ito":["rough_linen",Color(.13,.13,.17),{"scale":5.0,"dirt":.4,"edge":Color(.35,.33,.33),"edge_amt":.35}],
	"bride_ito":["rough_linen",Color(.62,.58,.55),{"scale":5.0,"dirt":.5}],
	"same":["rough_linen",Color(.62,.58,.50),{"scale":9.0,"dirt":.6}],
	"iron":["rusty_metal_02",Color(.17,.155,.15),{"scale":2.0,"metal":.85,"rough":.8,"dirt":.5,"edge":Color(.45,.43,.42),"edge_amt":.9,"scratch":.5}],
	"silver":["rusty_metal_02",Color(.55,.56,.58),{"scale":2.0,"metal":.95,"rough":.55,"dirt":.5,"edge":Color(.9,.9,.92),"edge_amt":.7}],
	"shaft":["weathered_planks",Color(.13,.035,.025),{"scale":2.0,"rough":.55,"dirt":.4,"edge":Color(.30,.20,.13),"edge_amt":.5}],
	"shaft_old":["weathered_planks",Color(.30,.235,.18),{"scale":2.0,"dirt":.6}],
	"feather":["rough_linen",Color(.60,.58,.55),{"scale":3.0,"dirt":.5}],
	"paper":["rough_linen",Color(1.0,.96,.88),{"scale":.6,"dirt":.35,"gain":1.6,"keep":.1,"back":.35,"flex":1.0}],
}
static func get_mat(n:String)->Material:
	if cache.has(n): return cache[n]
	var m:Material=null
	if CH.has(n): var c:Array=CH[n]; m=ch(c[0],c[1],c[2])
	elif n.begins_with("blade"): m=sm("blade",{"blade":{},"blade_rust":{"rust":.95,"steel":Color(.36,.33,.31),"rough":.5,"hamon":.3},"blade_old":{"rust":.45,"steel":Color(.45,.45,.46),"rough":.36},"blade_wet":{"steel":Color(.60,.68,.72),"rough":.14,"rust":.15},"blade_b":{"steel":Color(.30,.30,.32),"rough":.34,"rust":.2}}.get(n,{}))
	elif n.begins_with("mask_"): m=sm("mask",{"alb":tex(n+"_diff"),"nrm":tex(n+"_nor"),"crack":tex(n+"_crack")})
	elif n=="mask": return get_mat("mask_hero")
	elif n=="hair": var s:=StandardMaterial3D.new(); s.albedo_color=Color(.022,.018,.018); s.roughness=.5; s.metallic_specular=.45; s.anisotropy_enabled=true; s.anisotropy=.7; s.cull_mode=BaseMaterial3D.CULL_DISABLED; m=s
	elif n=="saya": var s:=StandardMaterial3D.new(); s.albedo_color=Color(.020,.014,.016); s.roughness=.20; s.clearcoat_enabled=true; s.clearcoat=.6; m=s
	elif n=="dark": var s:=StandardMaterial3D.new(); s.albedo_color=Color(.006,.005,.006); s.roughness=1; s.metallic_specular=0; m=s
	elif n=="ember": m=glow(Color(1,.36,.08),6.0)
	if m==null: push_warning("нет материала "+n); m=StandardMaterial3D.new()
	cache[n]=m; return m
static func glow(c:Color,e:float)->StandardMaterial3D:
	var s:=StandardMaterial3D.new(); s.albedo_color=Color(0,0,0); s.emission_enabled=true; s.emission=c; s.emission_energy_multiplier=e; return s
static func dress(n:Node)->void:
	for mi:MeshInstance3D in n.find_children("*","MeshInstance3D",true,false):
		for i in mi.mesh.get_surface_count():
			var q:=mi.mesh.surface_get_material(i); mi.set_surface_override_material(i,get_mat(q.resource_name if q else "?"))
