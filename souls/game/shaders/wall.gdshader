shader_type spatial;
render_mode unshaded,cull_disabled,depth_draw_never,shadows_disabled;
#include "res://shaders/lib.gdshaderinc"
// Туман, запирающий поле боя
uniform float a=0.0; uniform vec3 col:source_color=vec3(.42,.51,.62); varying vec3 wp;
void vertex(){ wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
void fragment(){ float u=UV.x*40.0; float n=fbm(vec2(u+TIME*.10,UV.y*3.0-TIME*.16))*.65+fbm(vec2(u*2.3-TIME*.2,UV.y*6.0-TIME*.3))*.35; float d=distance(wp,hero_pos); float near=smoothstep(9.0,2.5,d); float hd=distance(CAMERA_POSITION_WORLD,hero_pos); float cut=smoothstep(hd*.95,hd*1.35+.5,distance(CAMERA_POSITION_WORLD,wp)); float e=smoothstep(1.0,.25,1.0-UV.y)*0.0+smoothstep(.0,.55,UV.y); ALBEDO=col*(.25+.5*n); ALPHA=clamp(smoothstep(.28,.75,n+UV.y*.35-.1)*e*(.28+.42*near)*a*cut,0.0,1.0); }
