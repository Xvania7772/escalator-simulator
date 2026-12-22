shader_type spatial;
render_mode cull_disabled,shadows_disabled,diffuse_lambert;
void fragment(){ vec2 u=UV*2.0-1.0; if(length(u*vec2(1.0+.8*u.y,1.0))>1.0) discard; ALBEDO=COLOR.rgb; ROUGHNESS=.25; SPECULAR=.6; }
