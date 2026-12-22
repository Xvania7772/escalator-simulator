extends Node3D
## Скорость кончика оружия по фазам клипа: чтобы ставить замах и активные кадры по делу.
func _ready()->void:
	var a:Dictionary=G.args; var r:=Rig.new(); add_child(r); r.setup("hero"); var N:=30
	for c in a.get("clips","").split(","):
		var out:=[]
		for lr in ["r","l"]:
			var line:=""; var pv:=Vector3.ZERO; var g:=r.sk.find_bone("grip."+lr)
			for i in N+1:
				r.act={}; r.play(c,PackedVector2Array(),.001,{"hold":true,"to":clampf(float(i)/N,.0001,1)}); r.fade=1.0; r.hips=r.sample(c,float(i)/N*Rig.dur(c),r.pose); r.straight=.2; r.apply(); var x:=r.sk.get_bone_global_pose(g); var p:=x.origin+x.basis.y*(.8 if lr=="r" else .5)
				if i: line+="%d "%int(p.distance_to(pv)*20)
				pv=p
			out.append(line)
		print(c," %.2f"%Rig.dur(c),"\n  R ",out[0]," | L ",out[1])
	get_tree().quit()
