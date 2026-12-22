shader_type spatial;
render_mode cull_disabled, diffuse_burley;
#include "res://shaders/lib.gdshaderinc"
uniform sampler2D alb:source_color,filter_linear_mipmap_anisotropic; uniform sampler2D nrm:hint_normal,filter_linear_mipmap_anisotropic; uniform sampler2D crack:filter_linear_mipmap_anisotropic;
uniform vec3 ember:source_color=vec3(1.0,.33,.06); uniform float glow=5.0; uniform vec3 tint:source_color=vec3(1.0);
instance uniform float dissolve:instance_index(0)=0.0; instance uniform vec4 flash:instance_index(1)=vec4(0.0); instance uniform float age:instance_index(3)=.25; instance uniform float blood:instance_index(2)=0.0; instance uniform float ghost:instance_index(5)=0.0;
void fragment(){ vec3 a=texture(alb,UV).rgb*tint; vec3 c=texture(crack,UV).rgb; float on=smoothstep(age+.03,age-.03,c.g); float k=smoothstep(.25,.6,c.r)*on; float soft=c.b*on; float ao=COLOR.r;
	a=mix(a,vec3(.20,.13,.09),soft*.75); a=mix(a,vec3(.012,.009,.008),k); a=mix(a,vec3(.16,.13,.10),(1.0-ao)*.7); a*=mix(.4,1.0,ao)*mix(1.0,.7,wetness);
	float pulse=.75+.25*sin(TIME*1.7+UV.y*7.0); float ds=dissolve>0.0?vn(UV*17.0):1.0; if(ds<dissolve*1.08) discard; float eg=dissolve>0.0?smoothstep(dissolve*1.08+.09,dissolve*1.08,ds):0.0;
	ALBEDO=a; NORMAL_MAP=texture(nrm,UV).rgb; NORMAL_MAP_DEPTH=1.1; ROUGHNESS=mix(mix(.46,.8,k),.25,wetness*.6); SPECULAR=.45; AO=ao; AO_LIGHT_AFFECT=.4; BACKLIGHT=vec3(.10,.05,.03);
	EMISSION=ember*glow*smoothstep(.55,.95,c.r)*on*pulse*smoothstep(.15,.55,age-c.g+.40)+ember*soft*.10*glow*.2+ember*eg*7.0+flash.rgb*flash.a*.4; if(!FRONT_FACING) ALBEDO*=.3; 
	if(ghost>0.0){ float ig=fract(52.9829189*fract(dot(FRAGCOORD.xy,vec2(.06711056,.00583715)))); if(ig<ghost*(.18+.82*smoothstep(.55,.0,1.0))) discard; ALBEDO=mix(ALBEDO,vec3(dot(ALBEDO,vec3(.33)))*vec3(.75,.9,1.15),ghost*.45); EMISSION+=ghost*(vec3(.10,.17,.30)*.35+vec3(.35,.55,.95)*1.3*pow(max(1.0-abs(dot(NORMAL,VIEW)),0.001),2.5)); } }
