class_name Nav
## Сетка проходимости 0.5 м по узлам рельефа: враги и бот обходят камни и стены.
const S:=.5
static var g:AStarGrid2D; static var ox:=0.0; static var oz:=0.0
static func build(w:World)->void:
	ox=w.x0; oz=w.z0; g=AStarGrid2D.new(); var W:=w.nx; var H:=w.ny; g.region=Rect2i(0,0,W,H); g.diagonal_mode=AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES; g.default_estimate_heuristic=AStarGrid2D.HEURISTIC_OCTILE; g.update(); g.fill_solid_region(g.region,true); var D:=w.SD
	for y in H:
		var k:=y*W
		for x in W:
			var s:=D[k+x]; if s<=134: continue # меньше .4 м до края
			g.set_point_solid(Vector2i(x,y),false); if s<146: g.set_point_weight_scale(Vector2i(x,y),1.8)
	for c in w.j.col:
		var top:float=(c[3]+c[5]) if c[0]=="c" else c[3]+c[6]*.5; var cx:float=c[1]; var cy:float=c[2]; var gr:=w.h(cx,-cy); if top<gr+.64 or (c[0]=="b" and c[3]-c[6]*.5>gr+2.0): continue
		var r:float=(c[4] if c[0]=="c" else Vector2(c[4],c[5]).length()*.5)+.36; var a:=cell(Vector3(cx-r,0,-cy+r)); var b:=cell(Vector3(cx+r,0,-cy-r)); var hx:=0.0; var hy:=0.0; if c[0]=="b": hx=c[4]*.5+.36; hy=c[5]*.5+.36
		for y in range(a.y,b.y+1): for x in range(a.x,b.x+1):
			if not g.is_in_bounds(x,y): continue
			var p:=Vector2(ox+x*S-cx,oz+y*S-cy)
			if c[0]=="c":
				if p.length()<r: g.set_point_solid(Vector2i(x,y),true)
			else: var q:=p.rotated(-c[7]); if absf(q.x)<hx and absf(q.y)<hy: g.set_point_solid(Vector2i(x,y),true)
static func cell(p:Vector3)->Vector2i: return Vector2i(roundi((p.x-ox)/S),roundi((-p.z-oz)/S))
static func pos(c:Vector2i)->Vector3: var x:=ox+c.x*S; var z:=-(oz+c.y*S); return Vector3(x,World.me.h(x,z),z)
static func near(c:Vector2i)->Vector2i: # ближайшая свободная клетка
	if g.is_in_boundsv(c) and not g.is_point_solid(c): return c
	for r in range(1,15): 
		var best:=c; var bd:=1e9
		for y in range(-r,r+1): for x in range(-r,r+1): if maxi(absi(x),absi(y))==r: var q:=c+Vector2i(x,y); if x*x+y*y<bd and g.is_in_boundsv(q) and not g.is_point_solid(q): bd=x*x+y*y; best=q
		if bd<1e8: return best
	return c
static func side(p:Vector3)->Vector2i: # свободная клетка с той же стороны столба или стены, где стоит p
	var c:=cell(p); if g.is_in_boundsv(c) and not g.is_point_solid(c): return c
	var sp:=World.me.get_world_3d().direct_space_state; var L:=[]
	for y in range(-3,4): for x in range(-3,4): var q:=c+Vector2i(x,y); if g.is_in_boundsv(q) and not g.is_point_solid(q): L.append([pos(q).distance_squared_to(p),q])
	L.sort_custom(func(a,b): return a[0]<b[0])
	for l in L: if sp.intersect_ray(PhysicsRayQueryParameters3D.create(p+Vector3.UP*.7,pos(l[1])+Vector3.UP*.7,1)).is_empty(): return l[1]
	return near(c)
static func line(a:Vector3,b:Vector3)->bool:
	var n:=int(Vector2(a.x-b.x,a.z-b.z).length()*4.0)+1
	for i in n+1: var c:=cell(a.lerp(b,float(i)/n)); if not g.is_in_boundsv(c) or g.is_point_solid(c): return false
	return true
static func path(a:Vector3,b:Vector3)->PackedVector3Array: # срезаем углы, чтобы не шагать по клеткам
	var o:=PackedVector3Array(); if g==null: return o
	var L:=g.get_id_path(side(a),side(b),true); if L.is_empty(): return o
	var i:=0; o.append(pos(L[0]))
	while i<L.size()-1:
		var k:=mini(i+14,L.size()-1); var p:=pos(L[i])
		while k>i+1 and not line(p,pos(L[k])): k-=1
		i=k; o.append(pos(L[k]))
	return o
static func solid(p:Vector3,r:float,v:bool)->void:
	if g==null: return
	var n:=int(r/S); var c0:=cell(p)
	for y in range(-n,n+1): for x in range(-n,n+1): var c:=c0+Vector2i(x,y); if g.is_in_boundsv(c): g.set_point_solid(c,v)
