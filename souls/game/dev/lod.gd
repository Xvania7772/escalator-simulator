extends Node3D
## Вес теневых сеток
func T(m:Mesh)->Array: return range(m.get_surface_count()).map(func(i): return m.surface_get_array_index_len(i)/3)
func sum(a:Array)->int: return a.reduce(func(x,y): return x+y,0)
func _ready()->void:
	for c in ["hero","foot","yari","hollow","archer","guard","bride","last","orin","gendzo","suzu"]:
		var g:Node3D=(load("res://models/%s.glb"%c) as PackedScene).instantiate()
		for m in g.find_children("*","MeshInstance3D",true,false): print(c," ",sum(T(m.mesh))," -> ",[.10,.16,.22].map(func(t): Mats.shc.clear(); return sum(T(Mats.shadow(m.mesh,t)))))
	for k in ["cedar_f0","cedar_f1","cedar_n0","pine_s0","pine_s1","maple0","maple1","bamboo0","bamboo1","bamboo2","torii0","torii1","m:rock_moss_set_02_0","m:rock_moss_set_02_4","m:rock_moss_set_01_0","grave0","grave1","grave2","house0","hall","twall","pier4","cedar_l1","bamboo_l","pine_l0","maple_l"]: Mats.dress_mesh(World.mesh(k)); print(k," ",T(World.mesh(k))," -> ",T(Mats.shadow(World.mesh(k),.30,1.0)))
	get_tree().quit()
