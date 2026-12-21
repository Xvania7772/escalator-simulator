class_name Pose
## Поворачивает кость в пространстве скелета, не трогая её родителей.
static func turn(sk:Skeleton3D,bone:String,axis:Vector3,deg:float)->void:
	var i:=sk.find_bone(bone)
	if i<0: i=sk.find_bone(bone.replace(".","_"))
	if i<0: push_warning("нет кости "+bone); return
	var g:=sk.get_bone_global_pose(i); g.basis=Basis(axis.normalized(),deg_to_rad(deg))*g.basis
	var p:=sk.get_bone_parent(i); var l:=(sk.get_bone_global_pose(p).affine_inverse()*g) if p>=0 else g; sk.set_bone_pose_rotation(i,l.basis.get_rotation_quaternion())
static func stance(h:Node3D)->void: # спокойная угроза: корпус вполоборота, клинок опущен
	var sk:Skeleton3D=h.find_children("*","Skeleton3D",true,false)[0]; var Y:=Vector3.UP; var Z:=Vector3.BACK; var X:=Vector3.RIGHT
	turn(sk,"spine",Y,-9); turn(sk,"chest",Y,-9); turn(sk,"chest",Z,-2.5); turn(sk,"chest",X,3)
	turn(sk,"upperarm.r",Z,24); turn(sk,"upperarm.l",Z,-30); turn(sk,"lowerarm.l",X,-10)
	turn(sk,"hand.r",X,34); turn(sk,"hand.r",Y,-22); turn(sk,"head",Y,15); turn(sk,"head",X,5); turn(sk,"head",Z,3)
