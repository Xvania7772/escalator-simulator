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
	var d:={"alb":tex(t+"_diff"),"nrm":tex(t+"_nor"),"arm":tex(t+"_arm"),"tint":tint}; d.merge(p,true); if d.get("pat") is String: d.pat=tex(d.pat)
	return sm("char",d)
# ткань, металл, солома: [текстура, цвет, параметры]
const CH:={
	"hakama":["rough_linen",Color(.115,.125,.165),{"spec":.12,"scale":2.0,"dirt":.75,"nstr":1.4,"sheen":.10}],
	"kimono":["rough_linen",Color(.19,.19,.215),{"spec":.12,"scale":2.0,"dirt":.6,"nstr":1.4}],
	"collar":["rough_linen",Color(.30,.28,.25),{"spec":.12,"scale":2.2,"dirt":.7}],
	"sleeve_in":["rough_linen",Color(.13,.12,.125),{"spec":.12,"scale":3.0,"dirt":.5}],
	"wrap":["hessian_230",Color(.40,.34,.27),{"scale":2.4,"dirt":.8}],
	"glove":["brown_leather",Color(.19,.155,.135),{"scale":2.0,"dirt":.5,"rough":.8,"nstr":.9}],
	"cord":["rough_linen",Color(.34,.034,.028),{"spec":.12,"scale":3.0,"dirt":.45,"vary":.35,"back":.1}],
	"scarf":["rough_linen",Color(.50,.014,.010),{"spec":.03,"scale":1.7,"dirt":.35,"keep":.2,"back":.10,"nstr":1.2}],
	"cloak":["hessian_230",Color(.185,.170,.165),{"spec":.12,"scale":1.5,"dirt":.85,"back":.10,"nstr":1.5}],
	"straw":["reed_roof_04",Color(.36,.27,.165),{"scale":1.0,"dirt":.8,"keep":.5,"back":.25,"vary":.45,"nstr":1.6}],
	"strawdark":["reed_roof_04",Color(.27,.20,.13),{"dirt":.5}],
	"bamboo":["reed_roof_04",Color(.46,.36,.21),{"dirt":.4}],
	"mino":["reed_roof_04",Color(.44,.345,.225),{"dirt":.55,"keep":.45,"back":.22,"vary":.6}],
	"earth":["rough_linen",Color(.175,.135,.10),{"spec":.12,"scale":2.0,"dirt":.9,"nstr":1.4}],
	"wrap_d":["hessian_230",Color(.24,.205,.165),{"scale":2.4,"dirt":.9}],
	"indigo":["rough_linen",Color(.072,.090,.135),{"spec":.12,"scale":2.0,"dirt":.8,"nstr":1.4}],
	"indigo_d":["rough_linen",Color(.052,.062,.092),{"spec":.12,"scale":2.0,"dirt":.8,"nstr":1.4}],
	"hakama_b":["rough_linen",Color(.060,.058,.068),{"spec":.12,"scale":2.0,"dirt":.7,"nstr":1.4}],
	"plum":["rough_linen",Color(.120,.088,.120),{"pat":"pat_wave","pattern":.7,"pattern_col":Color(.19,.155,.18),"spec":.12,"scale":2.0,"dirt":.6,"nstr":1.3}],
	"shawl":["hessian_230",Color(.29,.245,.27),{"spec":.12,"scale":2.0,"dirt":.6,"back":.12}],
	"furi":["rough_linen",Color(.27,.030,.034),{"spec":.18,"scale":1.6,"dirt":.65,"nstr":1.1,"keep":.1,"pat":"pat_kiku","pattern":.55,"pattern_col":Color(.40,.30,.19),"back":.08}],
	"suzu_k":["rough_linen",Color(.40,.030,.030),{"spec":.18,"scale":2.6,"dirt":.25,"keep":.1,"pat":"pat_hemp","pattern":.62,"pattern_col":Color(.50,.30,.22),"back":.08}],
	"shiro":["rough_linen",Color(.40,.425,.42),{"pat":"pat_kiku","pattern":.4,"pattern_col":Color(.29,.315,.31),"spec":.22,"scale":1.6,"dirt":.95,"dirt_col":Color(.075,.105,.085),"gain":1.7,"keep":.1,"nstr":1.1,"back":.16}],
	"aka":["rough_linen",Color(.34,.016,.022),{"spec":.18,"scale":1.8,"dirt":.6,"keep":.1,"back":.10}],
	"obi":["quatrefoil_jacquard_fabric",Color(.26,.19,.085),{"spec":.3,"scale":3.0,"dirt":.5,"keep":.2,"pat":"pat_wave","pattern":.6,"pattern_col":Color(.10,.11,.16)}],
	"obi_w":["quatrefoil_jacquard_fabric",Color(.50,.50,.46),{"spec":.3,"scale":3.0,"dirt":.7,"keep":.2,"pat":"pat_wave","pattern":.6,"pattern_col":Color(.50,.40,.22)}],
	"tabi":["rough_linen",Color(.42,.40,.37),{"spec":.12,"scale":3.0,"dirt":.9}],
	"geta_b":["weathered_planks",Color(.055,.045,.045),{"scale":2.0,"dirt":.6}],
	"doll_w":["clay_plaster",Color(.56,.53,.49),{"spec":.45,"scale":2.0,"gain":1.5,"keep":.1,"dirt":.45,"rough":.55,"nstr":.3}],
	"skin_w":["clay_plaster",Color(.40,.44,.42),{"spec":.5,"scale":2.0,"gain":1.5,"keep":.1,"dirt":.5,"rough":.5,"nstr":.3,"back":.12}],
	"skin_d":["brown_leather",Color(.30,.245,.185),{"scale":2.0,"dirt":.6,"keep":.2,"nstr":1.1}],
	"skin":["clay_plaster",Color(.72,.50,.36),{"spec":.4,"scale":3.0,"gain":1.35,"keep":.1,"dirt":.35,"rough":.75,"nstr":.35,"back":.10}],
	"nail":["rusty_metal_02",Color(.10,.085,.075),{"scale":2.0,"rough":.6}],
	"bone":["clay_plaster",Color(.60,.52,.38),{"spec":.4,"scale":3.0,"gain":1.4,"dirt":.7,"rough":.6}],
	"lacq_r":["rusty_metal_02",Color(.27,.105,.070),{"scale":1.4,"metal":.55,"rough":.70,"edge":Color(.40,.30,.22),"edge_amt":.65,"scratch":.5,"dirt":.7,"vary":.35,"nstr":.8,"keep":.35,"gain":1.6}],
	"lacq_b":["rusty_metal_02",Color(.115,.135,.165),{"scale":1.4,"metal":.60,"rough":.62,"edge":Color(.42,.38,.34),"edge_amt":.6,"scratch":.5,"dirt":.65,"vary":.3,"nstr":.7,"keep":.25,"gain":1.6}],
	"lacq_k":["rusty_metal_02",Color(.085,.076,.080),{"scale":1.4,"metal":.70,"rough":.45,"edge":Color(.46,.34,.22),"edge_amt":.65,"scratch":.5,"dirt":.45,"vary":.3,"nstr":.6,"keep":.2,"gain":1.6}],
	"lacq_g":["rusty_metal_02",Color(.150,.170,.135),{"scale":1.2,"metal":.70,"rough":.60,"edge":Color(.52,.42,.26),"edge_amt":.7,"scratch":.5,"dirt":.65,"dirt_col":Color(.10,.12,.07),"vary":.3,"nstr":.8,"keep":.35,"gain":1.7}],
	"iron_r":["rusty_metal_02",Color(.23,.16,.125),{"scale":1.6,"metal":.7,"rough":.8,"dirt":.6,"keep":.5,"edge":Color(.42,.36,.31),"edge_amt":.7,"scratch":.5}],
	"edge_r":["rusty_metal_02",Color(.23,.165,.12),{"scale":2.5,"metal":.7,"rough":.75,"dirt":.6}],
	"edge_b":["rusty_metal_02",Color(.17,.15,.145),{"scale":2.5,"metal":.9,"rough":.5,"dirt":.4,"edge":Color(.6,.56,.5),"edge_amt":.6}],
	"gold_d":["rusty_metal_02",Color(.42,.29,.135),{"scale":1.5,"metal":.9,"rough":.62,"dirt":.65,"edge":Color(.80,.60,.30),"edge_amt":.7}],
	"cord_o":["rough_linen",Color(.32,.115,.030),{"spec":.12,"scale":3.0,"dirt":.6,"vary":.35}],
	"cord_n":["rough_linen",Color(.06,.10,.20),{"spec":.12,"scale":3.0,"dirt":.5,"vary":.35}],
	"cord_w":["rough_linen",Color(.44,.42,.38),{"spec":.12,"scale":3.0,"dirt":.7,"vary":.35}],
	"cloak_b":["hessian_230",Color(.075,.070,.072),{"spec":.12,"scale":1.5,"dirt":.8,"back":.06,"nstr":1.5}],
	"cloak_r":["hessian_230",Color(.21,.050,.036),{"spec":.12,"scale":1.5,"dirt":.95,"back":.08,"nstr":1.5}],
	"cloak_e":["hessian_230",Color(.062,.056,.058),{"spec":.12,"scale":1.5,"dirt":.5,"dirt_col":Color(.20,.19,.185),"back":.06,"nstr":1.5}],
	"burnt":["rough_linen",Color(.090,.080,.080),{"spec":.12,"scale":2.0,"dirt":.7,"dirt_col":Color(.24,.225,.215),"nstr":1.4}],
	"ash":["rough_linen",Color(.40,.385,.37),{"spec":.12,"scale":1.8,"dirt":.65,"nstr":1.2,"back":.10}],
	"flag":["hessian_230",Color(.27,.075,.045),{"spec":.12,"scale":1.6,"dirt":.9,"back":.22,"nstr":1.4}],
	"apron":["brown_leather",Color(.21,.135,.085),{"scale":1.2,"dirt":.8,"nstr":1.3,"rough":.9}],
	"shide":["rough_linen",Color(.42,.39,.33),{"scale":1.2,"dirt":1.0,"gain":1.6,"keep":.1,"back":.2,"flex":1.0}],
	"weed":["rough_linen",Color(.050,.095,.045),{"spec":.5,"scale":3.0,"dirt":.3,"rough":.5}],
	"rope":["reed_roof_04",Color(.44,.34,.23),{"dirt":.5}],
	"lacquer":["rusty_metal_02",Color(.24,.235,.25),{"scale":1.4,"metal":.80,"rough":.46,"edge":Color(.50,.44,.37),"edge_amt":.60,"scratch":.55,"dirt":.45,"vary":.30,"nstr":.55,"keep":.25,"gain":1.6}],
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
# мир: [шейдер, текстура, цвет, параметры]
const EN:={
	"stone":["prop_tri_see","rock_face_03",Color(.50,.50,.52),{"scale":.62,"keep":.35,"moss":.62,"edge":Color(.42,.42,.42),"edge_amt":.35,"nstr":.9}],
	"stone_g":["prop_tri","rock_face_03",Color(.40,.41,.44),{"scale":.8,"keep":.3,"moss":.42,"edge":Color(.42,.42,.42),"edge_amt":.4,"nstr":.7}],
	"rock":["prop_tri","rock_face_03",Color(.40,.40,.41),{"scale":.42,"keep":.45,"moss":.62,"edge":Color(.4,.4,.4),"edge_amt":.0,"nstr":1.2,"damp":1.0}],
	"stone_d":["prop_tri","rock_face_03",Color(.10,.10,.11),{"scale":.8,"keep":.3}],
	"stair":["prop_tri","rock_pitted_mossy",Color(.46,.46,.48),{"scale":.75,"keep":.30,"moss":.30,"vary":.32,"edge":Color(.36,.36,.36),"edge_amt":.25,"nstr":1.1,"damp":1.0,"rough":.92}],
	"plaster":["prop_see","clay_plaster",Color(.62,.58,.52),{"scale":1.0,"keep":.4,"gain":1.3,"dirt":.9,"worn":Color(.20,.155,.11),"worn_amt":.62}],
	"plaster_l":["prop_see","clay_plaster",Color(.72,.70,.66),{"scale":1.0,"keep":.3,"gain":1.3,"dirt":.8}],
	"clay":["prop_see","clay_plaster",Color(.42,.33,.235),{"scale":1.0,"gain":1.25,"dirt":.9,"worn":Color(.12,.085,.055),"worn_amt":.70}],
	"torii_red":["prop_see","weathered_peeling_timber",Color(.62,.105,.052),{"scale":1.0,"keep":.05,"gain":1.9,"lacq":.80,"vary":.18,"worn":Color(.135,.105,.09),"worn_amt":.60,"edge":Color(.20,.14,.11),"edge_amt":.55,"moss":.10,"rough":.95,"nstr":1.2,"dirt":.7}],
	"torii_black":["prop_see","weathered_planks",Color(.075,.072,.078),{"scale":1.0,"keep":.2,"rough":.8,"moss":.25,"edge":Color(.18,.16,.15),"edge_amt":.5}],
	"plaque":["prop","weathered_planks",Color(.13,.085,.05),{"scale":2.0}],
	"wood_dark":["prop_see","weathered_planks",Color(.235,.190,.155),{"snowk":.0,"scale":1.0,"keep":.4,"edge":Color(.24,.20,.17),"edge_amt":.5,"dirt":.6,"moss":.08}],
	"wood_old":["prop_see","weathered_planks",Color(.30,.255,.215),{"scale":1.0,"keep":.35,"edge":Color(.36,.33,.29),"edge_amt":.35,"dirt":.7,"moss":.10,"vary":.3}],
	"wood_floor":["prop","japanese_wooden_wall",Color(.80,.62,.48),{"snowk":.0,"scale":.7,"keep":.5,"vary":.25,"dirt":.6,"rough":.85}],
	"wood_wet":["prop","weathered_planks",Color(.17,.145,.125),{"scale":1.0,"keep":.35,"edge":Color(.26,.24,.22),"edge_amt":.4,"dirt":.6,"moss":.22,"vary":.35,"damp":1.2,"rough":.8}],
	"tile":["prop","grey_roof_tiles_02",Color(.145,.152,.168),{"scale":.6,"keep":.2,"rough":.72,"moss":.34,"edge":Color(.30,.30,.31),"edge_amt":.35,"dirt":.5}],
	"thatch":["prop_see","thatch_roof_angled",Color(.30,.245,.18),{"scale":1.0,"keep":.45,"moss":.50,"dirt":.7,"nstr":1.8}],
	"bark":["prop_see","japanese_cedar_bark",Color(.36,.29,.245),{"scale":1.0,"keep":.6,"moss":.0,"nstr":1.7,"dirt":.5,"vary":.25}],
	"bark_m":["prop_see","pine_bark",Color(.22,.19,.175),{"scale":1.4,"keep":.35,"moss":.25,"nstr":1.4}],
	"bamboo_g":["prop_see","weathered_planks",Color(.155,.20,.085),{"scale":2.0,"keep":.0,"rough":.42,"nstr":.25,"vary":.45,"flex":1.0,"dirt":.4}],
	"bamboo_d":["prop_see","weathered_planks",Color(.33,.28,.19),{"scale":2.0,"keep":.2,"rough":.75,"nstr":.4,"vary":.3}],
	"iron_w":["prop","rusty_metal_02",Color(.17,.14,.13),{"scale":2.0,"metal":.7,"rough":.85,"edge":Color(.38,.35,.33),"edge_amt":.6}],
	"bronze":["prop","rusty_metal_02",Color(.155,.185,.155),{"scale":.9,"keep":.35,"metal":.75,"rough":.70,"edge":Color(.50,.38,.20),"edge_amt":.75,"dirt":.7,"worn":Color(.10,.20,.165),"worn_amt":.42}],
	"coal":["prop","pine_bark",Color(.035,.03,.03),{"scale":2.0}],
	"ash":["prop","clay_plaster",Color(.40,.39,.38),{"scale":2.0}],
	"wax":["prop","clay_plaster",Color(.75,.66,.50),{"scale":3.0,"keep":.1,"gain":1.3,"rough":.6,"back":.35,"nstr":.2}],
	"rope":["prop_see","reed_roof_04",Color(.44,.34,.23),{"scale":1.0,"dirt":.5,"moss":.15}],
	"paper":["prop_see","rough_linen",Color(.80,.77,.70),{"scale":.6,"dirt":.3,"gain":1.5,"keep":.1,"back":.35,"flex":1.0}],
	"shoji":["prop","rough_linen",Color(.62,.57,.48),{"scale":.8,"dirt":.8,"gain":1.5,"keep":.1,"back":.25,"worn":Color(.24,.19,.13),"worn_amt":.5}],
	"banner":["prop","hessian_230",Color(.30,.032,.026),{"scale":1.2,"keep":.1,"gain":1.8,"dirt":.8,"flex":1.6,"back":.3,"nstr":1.3}],
	"bib":["prop","rough_linen",Color(.44,.035,.028),{"scale":2.0,"keep":.1,"gain":1.7,"dirt":.8,"flex":.6,"back":.15}],
	"net":["prop","hessian_230",Color(.26,.23,.18),{"scale":1.0,"flex":1.0}],
}
const LF:={"lf_maple":["maple",Color(1.05,.50,.42),Color(1.10,.80,.40),Color(.55,.06,.03),{"flex":1.0}],"lf_cedar":["cedar",Color(.60,.66,.56),Color(.44,.54,.50),Color(.05,.08,.03),{"flex":.7,"snowy":.8}],"lf_pine_snow":["pine_snow",Color(.72,.76,.86),Color(.55,.62,.72),Color(.06,.08,.08),{"flex":.6}],"lf_bamboo":["bambooleaf",Color(.80,.90,.55),Color(.95,.85,.50),Color(.16,.22,.05),{"flex":1.2}]}
const GR:={"grass":[Color(.030,.045,.016),Color(.17,.19,.07),.35,1.0],"grass_dry":[Color(.075,.060,.030),Color(.36,.29,.17),.35,1.1],"plume":[Color(.45,.40,.33),Color(.62,.56,.48),.5,1.2],"higan":[Color(.55,.010,.012),Color(.72,.025,.02),.45,1.0],"stem":[Color(.08,.12,.04),Color(.12,.16,.06),.2,1.0],"cattail":[Color(.10,.055,.03),Color(.13,.07,.04),.0,1.0],"leaf":[Color(.42,.020,.010),Color(.58,.10,.015),.35,0.0]}
static func get_mat(n:String)->Material:
	if cache.has(n): return cache[n]
	var m:Material=null
	if CH.has(n): var c:Array=CH[n]; m=ch(c[0],c[1],c[2])
	elif n.begins_with("blade"): m=sm("blade",{"blade":{},"blade_rust":{"rust":.95,"steel":Color(.36,.33,.31),"rough":.5,"hamon":.3},"blade_old":{"rust":.45,"steel":Color(.45,.45,.46),"rough":.36},"blade_wet":{"steel":Color(.60,.68,.72),"rough":.14,"rust":.15},"blade_b":{"steel":Color(.30,.30,.32),"rough":.34,"rust":.2}}.get(n,{}))
	elif n.begins_with("mask_"): m=sm("mask",{"alb":tex(n+"_diff"),"nrm":tex(n+"_nor"),"crack":tex(n+"_crack")})
	elif n=="mask": return get_mat("mask_hero")
	elif n.begins_with("hair"): var s:=StandardMaterial3D.new(); s.albedo_color={"hair":Color(.014,.012,.013),"hair_w":Color(.50,.49,.48),"hair_g":Color(.27,.255,.24)}[n]; s.roughness=.72; s.metallic_specular=.16; s.cull_mode=BaseMaterial3D.CULL_DISABLED; m=s
	elif n=="saya": var s:=StandardMaterial3D.new(); s.albedo_color=Color(.020,.014,.016); s.roughness=.20; s.clearcoat_enabled=true; s.clearcoat=.6; m=s
	elif n=="dark": var s:=StandardMaterial3D.new(); s.albedo_color=Color(.006,.005,.006); s.roughness=1; s.metallic_specular=0; m=s
	elif n=="ember": m=glow(Color(1,.36,.08),6.0)
	elif n=="ember_w": m=glow(Color(1,.62,.34),2.2)
	elif n=="ember_c": m=glow(Color(.35,.85,1.0),4.5)
	elif n=="eye": var s:=StandardMaterial3D.new(); s.albedo_color=Color(.035,.022,.016); s.roughness=.15; m=s
	elif EN.has(n):
		var c:Array=EN[n]; var d:={"alb":tex(c[1]+"_diff"),"nrm":tex(c[1]+"_nor"),"arm":tex(c[1]+"_arm"),"tint":c[2]}; d.merge(c[3],true); m=sm(c[0],d)
	elif LF.has(n): var c:Array=LF[n]; var d:={"alb":tex(c[0]+"_diff"),"nrm":tex(c[0]+"_nor"),"tint":c[1],"tint2":c[2],"back":c[3]}; d.merge(c[4],true); m=sm("leaf",d)
	elif GR.has(n): var c:Array=GR[n]; m=sm("grass",{"col":c[0],"tip":c[1],"back":c[2],"flex":c[3]})
	elif n in ["glow","lamp_paper","shoji_lit"]: m=sm("paper_glow",{"col":Color(1,.46,.15) if n!="lamp_paper" else Color(1,.38,.12),"e":{"glow":5.0,"lamp_paper":3.4,"shoji_lit":.55}[n],"ribs":1.0 if n=="lamp_paper" else 0.0})
	elif n=="flame": m=glow(Color(1,.55,.18),9.0)
	elif n=="coal_hot": m=sm("coal",{})
	elif n=="ink": var s:=StandardMaterial3D.new(); s.albedo_color=Color(.02,.018,.02); s.roughness=.8; m=s
	elif n.begins_with("m_") and tex(n+"_diff"):
		if n.begins_with("m_fern") or n.begins_with("m_weed") or n.begins_with("m_grass") or n.begins_with("m_shrub") or n.begins_with("m_nettle"): m=sm("grass",{"alb":tex(n+"_diff"),"use_tex":1.0,"tint":Color(.56,.58,.36) if n.begins_with("m_fern") else Color(.5,.53,.32),"back":.30,"flex":.55})
		else: m=sm("prop",{"alb":tex(n+"_diff"),"nrm":tex(n+"_nor"),"arm":tex(n+"_arm"),"tint":Color(.72,.71,.70),"keep":.8,"moss":.35 if "rock" in n else .1,"vary":.2,"damp":1.0})
	if m==null: push_warning("нет материала "+n); m=StandardMaterial3D.new()
	cache[n]=m; return m
static func glow(c:Color,e:float)->StandardMaterial3D:
	var s:=StandardMaterial3D.new(); s.albedo_color=Color(0,0,0); s.emission_enabled=true; s.emission=c; s.emission_energy_multiplier=e; return s
static func dress(n:Node)->void:
	for mi:MeshInstance3D in n.find_children("*","MeshInstance3D",true,false):
		for i in mi.mesh.get_surface_count():
			var q:=mi.mesh.surface_get_material(i); mi.set_surface_override_material(i,get_mat(q.resource_name if q else "?"))
static func dress_mesh(m:Mesh)->Mesh:
	for i in m.get_surface_count(): var q:=m.surface_get_material(i); m.surface_set_material(i,get_mat(q.resource_name if q and q.resource_name!="" else "stone"))
	return m
## Сетка только для тени: все глухие части слиты в одну и упрощены, листва оставлена своей (ей нужна прорезь). Один вызов вместо двадцати.
static var shc:={}
static func shadow(m:Mesh,tol:=.19,leaf:=.19)->Mesh:
	if DisplayServer.get_name()=="headless": return m
	if shc.has(m): return shc[m]
	var out:=ArrayMesh.new(); var V:=PackedVector3Array(); var B:=PackedInt32Array(); var W:=PackedFloat32Array(); var I:=PackedInt32Array(); var fl:=0
	var sz:=m.get_aabb().get_longest_axis_size(); tol=minf(tol,sz*.13); leaf=minf(leaf,sz*.12); var leafs:=[]
	for i in m.get_surface_count():
		var mt:=m.surface_get_material(i); var a:=m.surface_get_arrays(i); var ix:PackedInt32Array=a[Mesh.ARRAY_INDEX]; var d:=RenderingServer.mesh_get_surface(m.get_rid(),i); var lf:bool=mt is ShaderMaterial and mt.shader.resource_path.get_file() in ["leaf.gdshader","grass.gdshader"]
		for l in d.get("lods",[]):
			if l.edge_length>(leaf if lf else tol): break
			var raw:PackedByteArray=l.index_data
			if d.vertex_count>65536: ix=raw.to_int32_array()
			else:
				ix=PackedInt32Array(); ix.resize(raw.size()/2)
				for k in ix.size(): ix[k]=raw.decode_u16(k*2)
		if lf: a[Mesh.ARRAY_INDEX]=ix; leafs.append([a,mt]); continue
		var v:PackedVector3Array=a[Mesh.ARRAY_VERTEX]; var re:=PackedInt32Array(); re.resize(v.size()); re.fill(-1); var nw:=0
		if a[Mesh.ARRAY_BONES]!=null: nw=a[Mesh.ARRAY_BONES].size()/v.size(); fl=Mesh.ARRAY_FLAG_USE_8_BONE_WEIGHTS if nw==8 else 0
		for q in ix:
			if re[q]<0:
				re[q]=V.size(); V.append(v[q])
				for b in nw: B.append(a[Mesh.ARRAY_BONES][q*nw+b]); W.append(a[Mesh.ARRAY_WEIGHTS][q*nw+b])
			I.append(re[q])
	if I.size():
		var a:=[]; a.resize(Mesh.ARRAY_MAX); a[Mesh.ARRAY_VERTEX]=V; a[Mesh.ARRAY_INDEX]=I
		if B.size()==V.size()*4 or B.size()==V.size()*8: a[Mesh.ARRAY_BONES]=B; a[Mesh.ARRAY_WEIGHTS]=W
		out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,a,[],{},fl); var pm:Material=cache.get("_sh")
		if pm==null: pm=StandardMaterial3D.new(); (pm as StandardMaterial3D).cull_mode=BaseMaterial3D.CULL_DISABLED; cache["_sh"]=pm
		out.surface_set_material(0,pm)
	for l in leafs: out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,l[0]); out.surface_set_material(out.get_surface_count()-1,l[1])
	shc[m]=out; return out
