shader_type spatial;
render_mode unshaded,cull_disabled,depth_draw_never,blend_add,shadows_disabled,fog_disabled;
#include "res://shaders/lib.gdshaderinc"
void fragment(){ float v=UV.y; float n=vn(vec2(v*46.0,UV.x*3.0)); float a=COLOR.a*COLOR.a*smoothstep(.0,.55,v)*mix(.25,1.0,smoothstep(.25,.75,n+v*.35))*smoothstep(1.0,.93,v); ALBEDO=COLOR.rgb*a*.85; ALPHA=1.0; }
