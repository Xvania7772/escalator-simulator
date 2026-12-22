shader_type spatial;
render_mode cull_disabled,shadows_disabled,depth_draw_never,blend_mix,unshaded;
#include "res://shaders/lib.gdshaderinc"
void vertex(){ mat4 b=mat4(INV_VIEW_MATRIX[0],INV_VIEW_MATRIX[1],INV_VIEW_MATRIX[2],MODEL_MATRIX[3]); float s=length(MODEL_MATRIX[0].xyz); float a=INSTANCE_CUSTOM.x; vec2 p=mat2(vec2(cos(a),sin(a)),vec2(-sin(a),cos(a)))*VERTEX.xy; VERTEX=vec3(p*s,0.0); MODELVIEW_MATRIX=VIEW_MATRIX*b; }
void fragment(){ vec2 u=UV*2.0-1.0; float r=length(u); float n=fbm(UV*5.0+COLOR.r*31.0); float a=smoothstep(.62,.50,r+(n-.5)*1.1); ALBEDO=COLOR.rgb*.35; ALPHA=a*COLOR.a; }
