shader_type spatial;
render_mode unshaded,cull_disabled,depth_draw_never,blend_add,shadows_disabled,fog_disabled;
void vertex(){ MODELVIEW_MATRIX=VIEW_MATRIX*mat4(INV_VIEW_MATRIX[0]*length(MODEL_MATRIX[0].xyz),INV_VIEW_MATRIX[1]*length(MODEL_MATRIX[0].xyz),INV_VIEW_MATRIX[2],MODEL_MATRIX[3]); }
void fragment(){ float r=length(UV*2.0-1.0); ALBEDO=COLOR.rgb*smoothstep(1.0,.0,r); }
