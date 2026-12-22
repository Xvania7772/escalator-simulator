shader_type spatial;
#include "res://shaders/lib.gdshaderinc"
void fragment(){ float n=fbm(UV*3.0+COLOR.a*9.0+vec2(TIME*.05,0.0)); ALBEDO=vec3(.02); ROUGHNESS=1.0; EMISSION=mix(vec3(.4,.03,.0),vec3(1.0,.42,.10),n)*smoothstep(.35,.7,n+.12*sin(TIME*1.7+COLOR.a*20.0))*6.0; }
