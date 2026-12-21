class_name Cast
## Кто как вооружён и стоит.
static func weapon(n:String)->Node3D:
	var s:PackedScene=load("res://models/weapons.glb"); var g:=s.instantiate(); var m:MeshInstance3D=g.find_child(n,true,false); var o:=Node3D.new(); var d:=m.duplicate(); d.transform=Transform3D.IDENTITY; o.add_child(d); g.free(); Mats.dress(o); return o
static func arm_rig(r:Rig,_who:String,w:String)->void:
	if not ResourceLoader.exists("res://models/weapons.glb"): return
	r.attach(weapon(w)); r.two=w in ["katana","naginata"]
