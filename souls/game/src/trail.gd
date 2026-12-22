class_name Trail extends MeshInstance3D
## След клинка: полоса, как мазок сухой кистью.
var im:=ImmediateMesh.new(); var P:=[]; var col:=Color.WHITE; const LIFE:=.16; var src:Node3D; var sa:=0.0; var sb:=1.0
func _init()->void: mesh=im; cast_shadow=SHADOW_CASTING_SETTING_OFF; material_override=Mats.sm("trail",{}); top_level=true; extra_cull_margin=100
func push(a:Vector3,b:Vector3,c:Color,n:Node3D,na:float,nb:float)->void: P.append([a,b,0.0]); col=c; src=n; sa=na; sb=nb
func stop()->void: pass
func _process(dt:float)->void:
	if P.is_empty(): if visible: im.clear_surfaces(); visible=false
	if P.is_empty(): return
	for q in P: q[2]+=dt
	var fresh:bool=P[-1][2]<.05
	P=P.filter(func(q): return q[2]<LIFE); im.clear_surfaces(); visible=P.size()>1
	var live:=fresh and is_instance_valid(src) # голова следа — там, где клинок сейчас, а не кадр назад
	if live: var x:=src.global_transform; P.append([x*Vector3(0,sa,0),x*Vector3(0,sb,0),0.0]); visible=true
	if P.size()<2: return
	global_transform=Transform3D.IDENTITY; im.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP); var n:=P.size()
	for i in n:
		var k:=4 if i<n-1 else 1
		for j in k:
			var u:=float(j)/4; var a:Vector3; var b:Vector3; var age:float=lerpf(P[i][2],P[mini(i+1,n-1)][2],u)/LIFE
			if j==0: a=P[i][0]; b=P[i][1]
			else: a=cr(i,u,0); b=cr(i,u,1)
			var c:=col; c.a=(1.0-age)*smoothstep(0.0,.55,(i+u)/(n-1)); im.surface_set_color(c); im.surface_set_uv(Vector2(age,0)); im.surface_add_vertex(a.lerp(b,minf(.92,age*1.1+.25*(1.0-(i+u)/(n-1))))); im.surface_set_color(c); im.surface_set_uv(Vector2(age,1)); im.surface_add_vertex(b)
	im.surface_end()
	if live: P.pop_back()
func cr(i:int,u:float,w:int)->Vector3: var n:=P.size(); var a:Vector3=P[i][w]; return a.cubic_interpolate(P[i+1][w],P[maxi(i-1,0)][w],P[mini(i+2,n-1)][w],u)
