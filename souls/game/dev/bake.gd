extends Node
## Поза героя -> tools/out/hero_pose.json: матрицы костей для tools/ue_export.py (в Unreal фигура идёт одной неподвижной сеткой)
func m(t:Transform3D)->Array: return [t.basis.x.x,t.basis.y.x,t.basis.z.x,t.origin.x,t.basis.x.y,t.basis.y.y,t.basis.z.y,t.origin.y,t.basis.x.z,t.basis.y.z,t.basis.z.z,t.origin.z]
func _ready()->void:
	var r:=Rig.new(); add_child(r); r.setup("hero"); Cast.arm_rig(r,"hero","katana"); r.reset_springs(); r.play("Idle",PackedVector2Array(),.001,{"hold":true,"to":.3}); Cast.relaxed(r)
	for i in 60: r.tick(1.0/30); await get_tree().process_frame
	var out:={"joints":{},"att":[]}; var inv:=r.global_transform.affine_inverse()
	for mi:MeshInstance3D in r.meshes():
		if mi.skin==null: out.att.append(m(inv*mi.global_transform)); continue
		for i in mi.skin.get_bind_count():
			var n:=String(mi.skin.get_bind_name(i)); var b:=mi.skin.get_bind_bone(i)
			if n!="": b=r.sk.find_bone(n)
			out.joints[r.sk.get_bone_name(b)]=m(inv*r.sk.global_transform*r.sk.get_bone_global_pose(b)*mi.skin.get_bind_pose(i))
	var f:=FileAccess.open("res://../tools/out/hero_pose.json",FileAccess.WRITE); f.store_string(JSON.stringify(out)); f.close(); print("кости ",out.joints.size()," оружие ",out.att.size()); get_tree().quit()
