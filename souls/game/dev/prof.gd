extends Node3D
func _ready()->void:
	var w:=World.new(); add_child(w); var t:=Time.get_ticks_msec(); w.load_data(); print("data ",Time.get_ticks_msec()-t); t=Time.get_ticks_msec()
	for k in w.j.kinds:
		var t2:=Time.get_ticks_msec(); var m:=World.mesh(k); if m==null: print("NULL ",k)
		if Time.get_ticks_msec()-t2>200: print(k," ",Time.get_ticks_msec()-t2)
	print("mesh ",Time.get_ticks_msec()-t); t=Time.get_ticks_msec(); w.colliders(); print("col ",Time.get_ticks_msec()-t); t=Time.get_ticks_msec(); w.terrain(); print("ter ",Time.get_ticks_msec()-t); t=Time.get_ticks_msec(); w.props(); print("props ",Time.get_ticks_msec()-t); t=Time.get_ticks_msec(); w.lights(); print("li ",Time.get_ticks_msec()-t); get_tree().quit()
