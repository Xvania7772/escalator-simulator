shader_type spatial;
render_mode cull_disabled,depth_draw_always;
#include "res://shaders/lib.gdshaderinc"
// Водяной гребень: плоская полоса поднимается валом
varying float hh;
void vertex(){ vec2 u=UV*2.0-1.0; float e=1.0-pow(abs(u.x),3.0); hh=e*exp(-((u.y-.25)*2.6*(u.y-.25)*2.6)); VERTEX.y+=hh*1.05+sin(u.x*9.0+TIME*7.0)*.05*hh; VERTEX.z+=hh*.45+u.x*u.x*-.7; }
void fragment(){ float n=fbm(UV*vec2(9.0,5.0)+vec2(0.0,-TIME*2.5)); float f=smoothstep(.45,.95,hh+n*.45-.15); ALBEDO=mix(vec3(.03,.07,.08),vec3(.75,.84,.86),f); ROUGHNESS=mix(.08,.6,f); METALLIC=.0; SPECULAR=.7; EMISSION=vec3(.05,.10,.12)*f; ALPHA=smoothstep(.02,.22,hh)*.92; }
