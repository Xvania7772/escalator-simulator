class_name Cast
## Кто как вооружён и стоит.
static func weapon(n:String)->Node3D:
	var s:PackedScene=load("res://models/weapons.glb"); var g:=s.instantiate(); var m:MeshInstance3D=g.find_child(n,true,false); var o:=Node3D.new(); var d:=m.duplicate(); d.transform=Transform3D.IDENTITY; o.add_child(d); g.free(); Mats.dress(o); return o
static func arm_rig(r:Rig,_who:String,w:String)->void:
	if not ResourceLoader.exists("res://models/weapons.glb"): return
	r.attach(weapon(w)); r.two=w in ["katana","naginata"]
static func hero_lights(r:Node3D)->void:
	for q in [[Vector3(1.6,3.0,-2.6),Color(.62,.80,1),2.6],[Vector3(-1.9,2.2,-2.2),Color(.55,.72,1),1.2]]:
		var l:=OmniLight3D.new(); l.light_color=q[1]; l.light_energy=q[2]; l.omni_range=4.5; l.light_volumetric_fog_energy=0; l.light_specular=1.0; r.add_child(l); l.position=q[0]
