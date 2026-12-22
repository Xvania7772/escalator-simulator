shader_type spatial;
render_mode unshaded,blend_add,cull_disabled,depth_draw_never,shadows_disabled;
#include "res://shaders/lib.gdshaderinc"
void vertex(){ mat4 mw=mat4(normalize(INV_VIEW_MATRIX[0])*length(MODEL_MATRIX[0]),vec4(0.0,length(MODEL_MATRIX[1]),0.0,0.0),normalize(INV_VIEW_MATRIX[2])*length(MODEL_MATRIX[2]),MODEL_MATRIX[3]); MODELVIEW_MATRIX=VIEW_MATRIX*mw; }
void fragment(){ vec2 u=UV*2.0-1.0; float n=vn(vec2(u.x*2.0+COLOR.r*7.0,u.y*2.0+TIME*4.0)); float w=mix(.75,.12,smoothstep(.6,-1.0,u.y)); float b=smoothstep(1.0,.1,length(vec2(u.x/w+(n-.5)*1.2,(u.y-.15)*.95))); ALBEDO=mix(COLOR.rgb*vec3(1.0,.55,.4),COLOR.rgb*vec3(1.0,1.6,2.2),b*b)*b; ALPHA=b; }
