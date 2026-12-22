class_name Fx
## Искры, брызги, пыль, листья, кольца. Всё одноразовое и само убирается.
static var root:Node3D; static var mats:={}; static var on:=true
static func burst(p:Vector3,o:Dictionary)->GPUParticles3D:
	if root==null or not on or DisplayServer.get_name()=="headless": return null
	var c:=root.get_viewport().get_camera_3d(); if c and c.global_position.distance_squared_to(p)>2500: return null
	var g:=GPUParticles3D.new(); g.one_shot=true; g.explosiveness=o.get("ex",.95); g.amount=o.n; g.lifetime=o.life; g.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; g.fixed_fps=60
	var m:=ParticleProcessMaterial.new(); m.direction=o.get("dir",Vector3.UP); m.spread=o.get("spread",60.0); m.initial_velocity_min=o.v*.35; m.initial_velocity_max=o.v; m.gravity=Vector3(0,o.get("g",-9.0),0); m.damping_min=o.get("damp",0.0); m.damping_max=o.get("damp",0.0)*1.6; m.scale_min=o.get("s0",.6); m.scale_max=o.get("s1",1.3); m.color=o.get("c",Color.WHITE)
	if o.has("box"): m.emission_shape=ParticleProcessMaterial.EMISSION_SHAPE_SPHERE; m.emission_sphere_radius=o.box
	if o.get("spin",0)>0: m.angle_min=-180; m.angle_max=180; m.angular_velocity_min=-o.spin; m.angular_velocity_max=o.spin
	if o.get("align",false): g.transform_align=GPUParticles3D.TRANSFORM_ALIGN_Z_BILLBOARD_Y_TO_VELOCITY
	else: m.particle_flag_rotate_y=o.get("ry",false)
	var cv:=Curve.new(); cv.add_point(Vector2(0,o.get("k0",1.0))); cv.add_point(Vector2(.22,o.get("km",lerpf(o.get("k0",1.0),o.get("k1",0.0),.22)))); cv.add_point(Vector2(1,o.get("k1",0.0))); var ct:=CurveTexture.new(); ct.curve=cv; m.scale_curve=ct
	if o.get("fade",false): var gr:=Gradient.new(); gr.set_color(0,Color(1,1,1,1)); gr.set_color(1,Color(1,1,1,0)); var gt:=GradientTexture1D.new(); gt.gradient=gr; m.color_ramp=gt
	g.process_material=m; g.draw_pass_1=o.mesh; root.add_child(g); g.global_position=p; g.emitting=true; g.get_tree().create_timer(o.life+.4).timeout.connect(g.queue_free); return g
static func q(name:String,sz:Vector2)->Mesh:
	var k:=name+str(sz); if mats.has(k): return mats[k]
	var m:=QuadMesh.new(); m.size=sz; m.material=Mats.sm("fx_"+name,{}); mats[k]=m; return m
static func sparks(p:Vector3,d:Vector3,n:=26,c:=Color(1,.62,.25))->void:
	burst(p,{"n":n,"life":.45,"v":8.5,"dir":d+Vector3.UP*.4,"spread":48.0,"g":-14.0,"c":c*3.0,"mesh":q("spark",Vector2(.014,.22)),"align":true}); flash(p,c,2.6,.10)
static func blood(p:Vector3,d:Vector3,n:=22,c:=Color(.20,.008,.006))->void: # тушь и кровь
	burst(p,{"n":n,"life":.55,"v":5.0,"dir":d*1.2+Vector3.UP*.5,"spread":34.0,"g":-12.0,"c":c,"mesh":q("drop",Vector2(.05,.17)),"align":true}); burst(p,{"n":5,"life":.38,"v":1.4,"dir":d,"spread":40.0,"g":-1.0,"c":Color(c.r,c.g,c.b,.75),"s0":.7,"s1":1.5,"k0":.5,"k1":1.3,"fade":true,"spin":60,"mesh":q("ink",Vector2(.5,.5))})
static func puff(p:Vector3,c:=Color(.45,.40,.36),s:=.7,n:=7)->void: burst(p+Vector3.UP*.12,{"n":n,"life":.9,"v":2.4*s,"spread":86.0,"g":.25,"damp":2.2,"box":.22*s,"c":Color(c.r*.55,c.g*.55,c.b*.55,.22),"s0":.7*s,"s1":1.7*s,"k0":.35,"k1":1.5,"fade":true,"spin":40,"mesh":q("smoke",Vector2(1,1))})
static func splash(p:Vector3,k:=1.0)->void:
	var y:=World.me.water if World.me else p.y; burst(Vector3(p.x,y+.02,p.z),{"n":int(8+16*k),"life":.55,"v":2.2+2.6*k,"spread":38.0,"g":-11.0,"c":Color(.34,.42,.45),"box":.10+.05*k,"k0":.15,"km":1.0,"s0":.4,"s1":1.0+k*.4,"mesh":q("drop",Vector2(.035,.11)),"align":true})
static func leaves(p:Vector3,n:=10)->void: burst(p+Vector3.UP*.1,{"n":n,"life":1.5,"v":2.6,"spread":60.0,"g":-2.2,"damp":1.2,"spin":260,"ry":true,"k1":.8,"mesh":World.mesh("leaf"),"s0":.8,"s1":1.4})
static func embers(p:Vector3,n:=40,r:=.5,c:=Color(1,.42,.10))->void: burst(p,{"n":n,"life":1.6,"v":1.3,"spread":50.0,"g":.9,"box":r,"ex":.5,"c":c*3.0,"s0":.4,"s1":1.1,"mesh":q("dot",Vector2(.035,.035))})
static func flash(p:Vector3,c:Color,e:float,life:float,r:=5.0)->void:
	if root==null or DisplayServer.get_name()=="headless": return
	var l:=OmniLight3D.new(); l.light_color=c; l.light_energy=e; l.omni_range=r; l.light_volumetric_fog_energy=.6; root.add_child(l); l.global_position=p; var tw:=l.create_tween(); tw.tween_property(l,"light_energy",0.0,life); tw.tween_callback(l.queue_free)
static func ring(p:Vector3,r:float,c:Color,life:=.5,ground:=true)->void:
	if root==null or DisplayServer.get_name()=="headless": return
	var m:=MeshInstance3D.new(); var pm:=PlaneMesh.new() if ground else QuadMesh.new(); pm.size=Vector2(2,2); m.mesh=pm; var sm:=Mats.sm("fx_ring",{"col":c}); m.material_override=sm; m.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; root.add_child(m); m.global_position=p+Vector3.UP*.06; m.scale=Vector3.ONE*r
	var tw:=m.create_tween(); tw.tween_method(func(v): sm.set_shader_parameter("t",v),0.0,1.0,life); tw.tween_callback(m.queue_free)
static func glint(p:Vector3,c:=Color(1,.95,.85),s:=.8,life:=.30)->void:
	if root==null or DisplayServer.get_name()=="headless": return
	var m:=MeshInstance3D.new(); var qm:=QuadMesh.new(); qm.size=Vector2(1,1); m.mesh=qm; var sm:=Mats.sm("fx_glint",{"col":c}); m.material_override=sm; m.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; root.add_child(m); m.global_position=p; m.scale=Vector3.ONE*s
	var tw:=m.create_tween(); tw.tween_method(func(v): sm.set_shader_parameter("t",v),0.0,1.0,life); tw.tween_callback(m.queue_free)
