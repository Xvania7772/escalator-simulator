shader_type spatial;
render_mode unshaded,cull_disabled,depth_draw_never,blend_add,shadows_disabled;
#include "res://shaders/lib.gdshaderinc"
uniform vec4 col:source_color=vec4(1.0); uniform float t=0.0;
void fragment(){ vec2 u=UV*2.0-1.0; float r=length(u); float e=1.0-pow(1.0-t,2.0); float w=.10*(1.0-t)+.02; float n=.5+.8*fbm(vec2(atan(u.y,u.x)*3.0,t*3.0)); ALBEDO=col.rgb*smoothstep(w,.0,abs(r-e*.92))*(1.0-t)*n*2.0; }
