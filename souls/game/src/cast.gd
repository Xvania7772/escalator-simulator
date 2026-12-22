class_name Cast
## Кто как вооружён и стоит.
static var _i:={}
static func info()->Dictionary:
	if _i.is_empty(): _i=JSON.parse_string(FileAccess.get_file_as_string("res://models/weapons.json"))
	return _i
static func weapon(n:String)->Node3D:
	var s:PackedScene=load("res://models/weapons.glb"); var g:=s.instantiate(); var m:MeshInstance3D=g.find_child(n,true,false); var o:=Node3D.new(); var d:=m.duplicate(); d.transform=Transform3D.IDENTITY; o.add_child(d); g.free(); Mats.dress(o); return o
static func arm_rig(r:Rig,_who:String,w:String)->void:
	if not ResourceLoader.exists("res://models/weapons.glb"): return
	r.attach(weapon(w)); r.two=w in ["katana","naginata"]
static func relaxed(r:Rig)->void: ## меч опущен к земле, плечи свободны
	r.two=false; r.stance={"upperarm.r":[[Vector3.BACK,24],[Vector3.RIGHT,18]],"lowerarm.r":[[Vector3.RIGHT,34],[Vector3.BACK,-8]],"upperarm.l":[[Vector3.BACK,-24],[Vector3.RIGHT,8]],"lowerarm.l":[[Vector3.RIGHT,16]]}
