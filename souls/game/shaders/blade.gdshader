shader_type spatial;
render_mode cull_disabled;
#include "res://shaders/lib.gdshaderinc"
uniform vec3 steel:source_color=vec3(.62,.66,.72); uniform float rust=0.0; uniform vec3 rust_col:source_color=vec3(.22,.09,.04); uniform float rough=.24; uniform float hamon=1.0; uniform vec3 burn:source_color=vec3(1.0,.30,.05);
instance uniform float fire:instance_index(4)=0.0; instance uniform float blood:instance_index(2)=0.0; instance uniform float dissolve:instance_index(0)=0.0; instance uniform vec4 flash:instance_index(1)=vec4(0.0);
void fragment(){ float u=UV.x,v=UV.y; float n=fbm(vec2(v*3.0,u*4.0)), n2=vn(vec2(v*60.0,u*30.0)); float edge=.70+.055*sin(v*19.0)+.05*(vn(vec2(v*14.0,1.0))-.5); float hm=smoothstep(edge-.035,edge+.03,u)*hamon;
	float line=vn(vec2(v*3.0,u*160.0)); vec3 a=steel*(.72+.12*line+.32*hm); float ro=rough+.10*line+.16*hm-.10*smoothstep(.93,1.0,u)+.12*n; float r=clamp(rust*smoothstep(.62-.4*rust,.80-.4*rust,n+.25*n2),0.0,1.0);
	a=mix(a,rust_col*(.5+n2),r); ro=mix(ro,.9,r); float b=blood*smoothstep(.70-.45*blood,.78-.45*blood,fbm(vec2(v*4.0,u*3.0)+5.0)); a=mix(a,vec3(.09,.003,.003),b); ro=mix(ro,.16,b);
	float ds=dissolve>0.0?vn(UV*vec2(9.0,12.0)):1.0; if(ds<dissolve*1.08) discard;
	float fl=fbm(vec2(v*5.0-TIME*2.6,u*2.0+TIME*.7)); ALBEDO=a; METALLIC=1.0-r*.9-b*.8; ROUGHNESS=ro; ANISOTROPY=.4; EMISSION=burn*fire*(1.2+7.0*smoothstep(.35,.8,fl)*mix(.4,1.0,u))+flash.rgb*flash.a*.5; }
